// Supabase (PostgREST) never returns more than 1000 rows per request, whatever `.limit(10000)` says. The app asks
// for `.limit(10000)` in many places expecting "everything", so counts such as "Assignments Created" froze at 1000.
//
// This fetch wrapper is plugged into both Supabase clients. A GET to the REST API with `limit` above one page is
// answered by reading page after page (1000 rows each) and returning ONE array, so every existing query keeps its
// meaning. Anything else (single-row requests, explicit ranges/offsets, counts, writes) goes through untouched.

const PAGE = 1000;
const MAX_PAGES = 200; // hard stop: 200,000 rows

const hasHeader = (h: Headers, name: string, part?: string) => {
  const v = h.get(name);
  return v !== null && (part === undefined || v.toLowerCase().includes(part));
};

export function createPaginatedFetch(base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const request = typeof input === 'object' && 'url' in input ? (input as Request) : null;
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.href : request!.url;
    const method = (init?.method || request?.method || 'GET').toUpperCase();
    if (method !== 'GET' || !urlStr.includes('/rest/v1/')) return base(input, init);

    const url = new URL(urlStr);
    const wanted = Number(url.searchParams.get('limit'));
    if (!(wanted > PAGE) || url.searchParams.has('offset')) return base(input, init);

    const headers = new Headers(init?.headers || request?.headers);
    if (hasHeader(headers, 'range') || hasHeader(headers, 'prefer', 'count=') || hasHeader(headers, 'accept', 'vnd.pgrst.object')) {
      return base(input, init);
    }

    // Stable order between pages: add the id as a tie-breaker (falls back to no tie-breaker if the table has no id)
    const withTieBreaker = (u: URL) => {
      const c = new URL(u.href);
      const order = c.searchParams.get('order');
      c.searchParams.set('order', order ? `${order},id.asc` : 'id.asc');
      return c;
    };

    const readAll = async (start: URL): Promise<Response> => {
      const rows: unknown[] = [];
      let first: Response | null = null;
      for (let page = 0; page < MAX_PAGES && rows.length < wanted; page++) {
        const u = new URL(start.href);
        u.searchParams.set('limit', String(Math.min(PAGE, wanted - rows.length)));
        u.searchParams.set('offset', String(rows.length));
        const res = await base(u.href, { ...init, headers });
        if (!res.ok) return res;
        if (!first) first = res.clone();
        const chunk = await res.json();
        if (!Array.isArray(chunk)) return base(input, init);
        rows.push(...chunk);
        if (chunk.length < Math.min(PAGE, wanted)) break;
      }
      const outHeaders = new Headers(first?.headers);
      outHeaders.delete('content-length');
      outHeaders.delete('content-encoding');
      outHeaders.delete('content-range');
      outHeaders.set('content-type', 'application/json');
      return new Response(JSON.stringify(rows), { status: 200, headers: outHeaders });
    };

    const ordered = await readAll(withTieBreaker(url));
    if (ordered.ok) return ordered;
    // the table may have no `id` column: read it without the tie-breaker
    const plain = await readAll(url);
    return plain.ok ? plain : ordered;
  };
}

export const paginatedFetch = createPaginatedFetch();
