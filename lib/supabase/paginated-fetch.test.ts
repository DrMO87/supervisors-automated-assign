import { describe, expect, it } from 'vitest';
import { createPaginatedFetch } from './paginated-fetch';

// A fake REST endpoint that behaves like Supabase: it never returns more than 1000 rows per request.
function fakeApi(total: number, opts: { hasId?: boolean } = {}) {
  const hasId = opts.hasId !== false;
  const calls: string[] = [];
  const base = (async (input: any) => {
    const url = new URL(String(input));
    calls.push(url.search);
    if (!hasId && (url.searchParams.get('order') || '').includes('id.asc')) {
      return new Response(JSON.stringify({ message: 'column id does not exist' }), { status: 400 });
    }
    const limit = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const rows = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({ n: offset + i }));
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { base, calls };
}

const URL_BASE = 'https://x.supabase.co/rest/v1/assignments?select=*';

describe('paginated fetch', () => {
  it('returns every row when the query asks for more than one page (the 1000 cap)', async () => {
    const { base, calls } = fakeApi(2500);
    const f = createPaginatedFetch(base);
    const rows = await (await f(`${URL_BASE}&limit=10000`)).json();
    expect(rows).toHaveLength(2500);
    expect(rows[0].n).toBe(0);
    expect(rows[2499].n).toBe(2499);
    expect(calls).toHaveLength(3);
  });

  it('respects a limit smaller than the table', async () => {
    const { base } = fakeApi(5000);
    const rows = await (await createPaginatedFetch(base)(`${URL_BASE}&limit=1500`)).json();
    expect(rows).toHaveLength(1500);
  });

  it('keeps an existing order and adds the id as a tie-breaker', async () => {
    const { base, calls } = fakeApi(1200);
    await createPaginatedFetch(base)(`${URL_BASE}&order=exam_date.asc&limit=10000`);
    expect(new URLSearchParams(calls[0]).get('order')).toBe('exam_date.asc,id.asc');
  });

  it('falls back when the table has no id column', async () => {
    const { base } = fakeApi(1800, { hasId: false });
    const rows = await (await createPaginatedFetch(base)(`${URL_BASE}&limit=10000`)).json();
    expect(rows).toHaveLength(1800);
  });

  it('leaves small limits, writes and single-row requests alone', async () => {
    const { base, calls } = fakeApi(3000);
    const f = createPaginatedFetch(base);
    await f(`${URL_BASE}&limit=500`);
    await f(`${URL_BASE}&limit=10000`, { method: 'POST', body: '{}' });
    await f(`${URL_BASE}&limit=10000`, { headers: { Accept: 'application/vnd.pgrst.object+json' } });
    await f('https://x.supabase.co/auth/v1/user?limit=10000');
    expect(calls).toHaveLength(4);
    expect(calls[0]).toContain('limit=500');
  });
});
