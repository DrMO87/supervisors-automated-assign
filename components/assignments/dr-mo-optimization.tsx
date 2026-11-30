'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, Play, RefreshCw, Sparkles, Square } from 'lucide-react';
import type { CriterionRow, OptimizerReport, OptimizerVerdict } from '@/lib/optimizer/types';

// "Dr. Mo Optimization": an optional step AFTER the standard auto-assignment. It re-decides who fills each place
// over the whole week at once and shows exactly what got better. Super administrators only, local version only.
// Nothing is saved unless the user presses "Use the optimized timetable".

interface WeekResult {
  weekStart: string;
  label: string;
  report: OptimizerReport;
  optimized: { assignments: unknown[]; reserves: unknown[] } | null;
}

type Status =
  | { state: 'loading' }
  | { state: 'hidden' } // not a super administrator, or not the local version
  | { state: 'setup'; reason: string }
  | { state: 'ready' };

const LIMITS = [
  { v: 30, label: '30 seconds' },
  { v: 60, label: '1 minute' },
  { v: 120, label: '2 minutes' },
  { v: 300, label: '5 minutes' },
  { v: 600, label: '10 minutes' },
];

const GROUPS: Array<{ key: CriterionRow['group']; title: string }> = [
  { key: 'rules', title: 'Rules that must never be broken' },
  { key: 'coverage', title: 'Coverage' },
  { key: 'quality', title: 'Shift quality' },
  { key: 'fairness', title: 'Fairness between colleagues' },
  { key: 'info', title: 'For information' },
];

const weekLabel = (w: string) =>
  `Week of ${new Date(`${w}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} (Saturday)`;

/** Adds the per-week reports into one table (counts add up; "largest gap" takes the worst week) */
function combine(results: WeekResult[]): { rows: CriterionRow[]; cohorts: Array<{ cohort: string; count: number; bMin: number; bMax: number; bSpread: number; aMin: number; aMax: number; aSpread: number }> } {
  const first = results[0].report.rows;
  const rows = first.map((r) => {
    const all = results.map((x) => x.report.rows.find((y) => y.key === r.key)!);
    const worst = r.key === 'largest';
    const f = (pick: (c: CriterionRow) => number) => {
      const v = worst ? Math.max(...all.map(pick)) : all.reduce((n, c) => n + pick(c), 0);
      return Number(v.toFixed(2));
    };
    return { ...r, before: f((c) => c.before), after: f((c) => c.after) };
  });
  const map = new Map<string, { cohort: string; count: number; bMin: number; bMax: number; bSpread: number; aMin: number; aMax: number; aSpread: number }>();
  for (const res of results) {
    for (const c of res.report.cohorts) {
      const cur = map.get(c.cohort);
      if (!cur) {
        map.set(c.cohort, { cohort: c.cohort, count: c.count, bMin: c.beforeMin, bMax: c.beforeMax, bSpread: c.beforeSpread, aMin: c.afterMin, aMax: c.afterMax, aSpread: c.afterSpread });
      } else if (c.beforeSpread > cur.bSpread || c.afterSpread > cur.aSpread) {
        // keep the week with the largest gap so the table shows the worst case
        map.set(c.cohort, {
          cohort: c.cohort, count: Math.max(cur.count, c.count),
          bMin: c.beforeSpread >= cur.bSpread ? c.beforeMin : cur.bMin, bMax: c.beforeSpread >= cur.bSpread ? c.beforeMax : cur.bMax, bSpread: Math.max(cur.bSpread, c.beforeSpread),
          aMin: c.afterSpread >= cur.aSpread ? c.afterMin : cur.aMin, aMax: c.afterSpread >= cur.aSpread ? c.afterMax : cur.aMax, aSpread: Math.max(cur.aSpread, c.afterSpread),
        });
      }
    }
  }
  return { rows, cohorts: [...map.values()] };
}

const verdictOf = (results: WeekResult[]): OptimizerVerdict => {
  const before = results.reduce((n, r) => n + r.report.baseline.score, 0);
  const after = results.reduce((n, r) => n + r.report.optimized.score, 0);
  if (results.some((r) => r.report.verdict === 'infeasible')) return 'infeasible';
  if (results.every((r) => r.report.verdict === 'unknown')) return 'unknown';
  if (results.some((r) => r.report.rows.find((x) => x.key === 'hard')!.after > 0)) return 'worse';
  if (after < before) return 'better';
  if (after > before) return 'worse';
  return 'equal';
};

function Banner({ tone, icon: Icon, children }: { tone: 'good' | 'warn' | 'info' | 'bad'; icon: typeof Info; children: React.ReactNode }) {
  const tones = {
    good: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    warn: 'bg-amber-50 text-amber-900 border-amber-200',
    info: 'bg-sky-50 text-sky-900 border-sky-200',
    bad: 'bg-red-50 text-red-800 border-red-200',
  } as const;
  return (
    <div role="status" className={`flex items-start gap-3 px-4 py-3 rounded-xl border text-sm leading-relaxed ${tones[tone]}`}>
      <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Delta({ before, after }: { before: number; after: number }) {
  if (after === before) return <span className="text-gray-400">no change</span>;
  const better = after < before;
  const diff = Number((after - before).toFixed(2));
  return <span className={better ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>{diff > 0 ? `+${diff}` : diff}</span>;
}

export function DrMoOptimization({ weeks, onApplied }: { weeks: string[]; onApplied: () => void }) {
  const [status, setStatus] = useState<Status>({ state: 'loading' });
  const [weekSel, setWeekSel] = useState<string>('all');
  const [limit, setLimit] = useState(60);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, elapsed: 0 });
  const [results, setResults] = useState<WeekResult[] | null>(null);
  const [error, setError] = useState('');
  const [apply, setApply] = useState<'idle' | 'confirm' | 'saving' | 'done'>('idle');
  const [applied, setApplied] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = async () => {
    setStatus({ state: 'loading' });
    try {
      const res = await fetch('/api/assignments/optimizer/status', { cache: 'no-store' });
      if (!res.ok) return setStatus({ state: 'hidden' });
      const j = await res.json();
      if (!j.supported) return setStatus({ state: 'hidden' });
      setStatus(j.available ? { state: 'ready' } : { state: 'setup', reason: j.reason || 'The optimization engine is not set up yet.' });
    } catch {
      setStatus({ state: 'hidden' });
    }
  };

  useEffect(() => {
    loadStatus();
    return () => {
      if (timer.current) clearInterval(timer.current);
      controller.current?.abort();
    };
  }, []);

  const targets = useMemo(() => (weekSel === 'all' ? weeks : [weekSel]), [weekSel, weeks]);

  const run = async () => {
    if (targets.length === 0) return;
    setRunning(true); setResults(null); setError(''); setApply('idle');
    setProgress({ done: 0, total: targets.length, elapsed: 0 });
    const started = Date.now();
    timer.current = setInterval(() => setProgress((p) => ({ ...p, elapsed: Math.round((Date.now() - started) / 1000) })), 500);
    controller.current = new AbortController();
    const collected: WeekResult[] = [];
    try {
      for (const week of targets) {
        const res = await fetch('/api/assignments/optimizer/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ weekStart: week, assignmentScope: 'all', timeLimitSec: limit }),
          signal: controller.current.signal,
        });
        const j = await res.json();
        if (!res.ok || !j.success) throw new Error(`${weekLabel(week)}: ${j.error || 'the optimization run failed.'}`);
        collected.push({ weekStart: week, label: j.label, report: j.report, optimized: j.optimized });
        setProgress((p) => ({ ...p, done: collected.length }));
      }
      setResults(collected);
    } catch (e: any) {
      if (e?.name === 'AbortError') setError('Stopped.');
      else setError(e?.message || 'The optimization run failed.');
      if (collected.length > 0) setResults(collected);
    } finally {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
    }
  };

  const stop = () => controller.current?.abort();

  const combined = useMemo(() => (results && results.length > 0 ? combine(results) : null), [results]);
  const verdict = results && results.length > 0 ? verdictOf(results) : null;
  const improvable = (results || []).filter((r) => r.optimized && r.report.verdict === 'better');

  const useOptimized = async () => {
    setApply('saving'); setError('');
    let done = 0;
    try {
      for (const r of improvable) {
        const res = await fetch('/api/assignments/optimizer/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ weekStart: r.weekStart, assignmentScope: 'all', assignments: r.optimized!.assignments, reserves: r.optimized!.reserves }),
        });
        const j = await res.json();
        if (!res.ok || !j.success) throw new Error(`${weekLabel(r.weekStart)}: ${j.error || 'the timetable could not be saved.'}`);
        done++;
      }
      setApplied(done);
      setApply('done');
      onApplied();
    } catch (e: any) {
      setError(`${e?.message || 'The timetable could not be saved.'}${done > 0 ? ` (${done} week(s) were saved before this problem.)` : ''}`);
      setApply('idle');
      if (done > 0) onApplied();
    }
  };

  if (status.state === 'hidden') return null;

  return (
    <section className="mt-6 card p-6 space-y-5" aria-labelledby="dr-mo-title">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-11 h-11 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-6 h-6 text-indigo-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="dr-mo-title" className="text-xl font-bold text-gray-900 flex flex-wrap items-center gap-2">
            Dr. Mo Optimization
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">Optional · local version only</span>
          </h2>
          <p className="text-sm text-gray-600 mt-1 max-w-3xl">
            Run this after the standard assignment. It looks at the whole week at once, keeps every room's staffing requirement,
            and re-decides who fills each place to make the workload fairer and the shifts better. You see exactly what changed
            before anything is saved.
          </p>
        </div>
      </div>

      {status.state === 'loading' && (
        <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Checking the optimization engine…</p>
      )}

      {status.state === 'setup' && (
        <Banner tone="warn" icon={AlertTriangle}>
          <p className="font-bold m-0">Dr. Mo Optimization is not set up on this computer yet</p>
          <p className="m-0 mt-1">{status.reason} Run this one-time setup in PowerShell, from the project folder:</p>
          <pre className="mt-2 p-3 rounded-lg bg-slate-900 text-slate-100 text-xs overflow-x-auto whitespace-pre">{'cd optimizer\npython -m venv .venv\n.venv\\Scripts\\python -m pip install -r requirements.txt'}</pre>
          <button type="button" onClick={loadStatus} className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100">
            <RefreshCw className="w-3.5 h-3.5" /> Check again
          </button>
        </Banner>
      )}

      {status.state === 'ready' && (
        <>
          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <label className="block">
              <span className="block text-xs font-medium text-gray-700 mb-1">Week</span>
              <select value={weekSel} onChange={(e) => setWeekSel(e.target.value)} disabled={running} className="border border-gray-300 rounded-md shadow-sm text-sm p-2 min-w-[16rem]">
                <option value="all">All weeks, one after the other</option>
                {weeks.map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-gray-700 mb-1">Time limit per week</span>
              <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} disabled={running} className="border border-gray-300 rounded-md shadow-sm text-sm p-2">
                {LIMITS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
              </select>
            </label>
            {!running ? (
              <button type="button" onClick={run} disabled={targets.length === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50">
                <Play className="w-4 h-4 fill-current" /> Run Dr. Mo Optimization
              </button>
            ) : (
              <button type="button" onClick={stop} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">
                <Square className="w-4 h-4" /> Stop
              </button>
            )}
          </div>

          {running && (
            <p className="text-sm text-gray-600 flex items-center gap-2" role="status">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              Working on week {Math.min(progress.done + 1, progress.total)} of {progress.total} · {progress.elapsed}s elapsed. It stops early when it proves nothing better exists.
            </p>
          )}
          {error && <Banner tone="bad" icon={AlertTriangle}>{error}</Banner>}
          {!results && !running && !error && (
            <p className="text-xs text-gray-500 flex items-start gap-2">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              It uses the same rules and settings as the standard assignment: availability, roles, weekly days, daily shifts, health rooms, oral exams and the workload-spread cap.
            </p>
          )}
        </>
      )}

      {results && combined && verdict && (
        <div className="space-y-5">
          {verdict === 'better' && (
            <Banner tone="good" icon={CheckCircle2}>
              <strong>Dr. Mo Optimization found a better timetable.</strong>{' '}
              {results.reduce((n, r) => n + r.report.changedPlaces, 0)} of {results.reduce((n, r) => n + r.report.totalPlaces, 0)} places changed hands. No hard rule is broken.
            </Banner>
          )}
          {verdict === 'equal' && <Banner tone="info" icon={Info}><strong>The current timetable is already as good as the engine can make it.</strong> Keeping it is fine.</Banner>}
          {verdict === 'worse' && <Banner tone="warn" icon={Info}><strong>The current timetable is better under these rules.</strong> Keep it, or try a longer time limit.</Banner>}
          {verdict === 'infeasible' && <Banner tone="warn" icon={AlertTriangle}><strong>No timetable can satisfy every hard rule together for this week.</strong> The staff available are not enough for the rooms and rules as set.</Banner>}
          {verdict === 'unknown' && <Banner tone="warn" icon={Info}>No timetable was found within the time limit. Try a longer limit.</Banner>}

          {/* before / after */}
          <div className="rounded-xl border border-gray-200 overflow-hidden">
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_4.5rem] sm:grid-cols-[minmax(0,1fr)_8rem_8rem_6rem] gap-x-3 px-4 py-2.5 bg-gray-50 border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-600">
              <span>Criterion (lower is better)</span>
              <span className="text-right">Current</span>
              <span className="text-right">Dr. Mo</span>
              <span className="text-right">Change</span>
            </div>
            {GROUPS.map((g) => {
              const items = combined.rows.filter((r) => r.group === g.key);
              if (items.length === 0) return null;
              return (
                <div key={g.key}>
                  <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 bg-gray-50/60 border-b border-gray-100">{g.title}</div>
                  {items.map((r) => (
                    <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_4.5rem] sm:grid-cols-[minmax(0,1fr)_8rem_8rem_6rem] gap-x-3 px-4 py-2 border-b border-gray-100 last:border-0 text-sm" title={r.hint}>
                      <span className="min-w-0 text-gray-800">{r.label}</span>
                      <span className="text-right tabular-nums text-gray-700">{r.before}</span>
                      <span className={`text-right tabular-nums ${!r.infoOnly && r.after < r.before ? 'font-bold text-emerald-700' : 'text-gray-900'}`}>{r.after}</span>
                      <span className="text-right tabular-nums text-xs self-center">{r.infoOnly ? <span className="text-gray-400">—</span> : <Delta before={r.before} after={r.after} />}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {/* peer groups */}
          {combined.cohorts.length > 0 && (
            <div className="rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-600">
                    <th className="text-left px-4 py-2.5">Peer group</th>
                    <th className="text-right px-3 py-2.5">People</th>
                    <th className="text-right px-3 py-2.5">Current (fewest – most)</th>
                    <th className="text-right px-3 py-2.5">Dr. Mo (fewest – most)</th>
                    <th className="text-right px-4 py-2.5">Gap</th>
                  </tr>
                </thead>
                <tbody>
                  {combined.cohorts.map((c) => (
                    <tr key={c.cohort} className="border-t border-gray-100">
                      <td className="px-4 py-2 font-medium text-gray-800">{c.cohort}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.count}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.bMin} – {c.bMax} <span className="text-gray-400">(gap {c.bSpread})</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{c.aMin} – {c.aMax} <span className="text-gray-400">(gap {c.aSpread})</span></td>
                      <td className="px-4 py-2 text-right tabular-nums"><Delta before={c.bSpread} after={c.aSpread} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-2 text-xs text-gray-500 border-t border-gray-100">Shifts per person (one shift = one period). With several weeks, the week with the largest gap is shown.</p>
            </div>
          )}

          {/* solved / still open */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <h3 className="text-sm font-bold text-emerald-900 mb-2">Problems that got better</h3>
              {results.some((r) => r.report.solved.length > 0) ? (
                <ul className="text-sm text-emerald-900 space-y-1 list-disc pl-5">
                  {combined.rows.filter((r) => !r.infoOnly && r.after < r.before).map((r) => <li key={r.key}>{r.label}: {r.before} → {r.after}</li>)}
                </ul>
              ) : <p className="text-sm text-emerald-900">Nothing could be improved further.</p>}
            </div>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="text-sm font-bold text-gray-800 mb-2">Still open after optimization</h3>
              {combined.rows.some((r) => !r.infoOnly && r.after > 0 && !['largest', 'spreadSum', 'imbalance'].includes(r.key)) ? (
                <ul className="text-sm text-gray-700 space-y-1 list-disc pl-5">
                  {combined.rows.filter((r) => !r.infoOnly && r.after > 0 && !['largest', 'spreadSum', 'imbalance'].includes(r.key)).map((r) => <li key={r.key}>{r.label}: {r.after}</li>)}
                </ul>
              ) : <p className="text-sm text-gray-700">Nothing — every checked problem is at zero.</p>}
            </div>
          </div>

          {/* per-week summary */}
          {results.length > 1 && (
            <div className="rounded-xl border border-gray-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-600">
                    <th className="text-left px-4 py-2.5">Week</th>
                    <th className="text-right px-3 py-2.5">Score before → after</th>
                    <th className="text-right px-3 py-2.5">Places changed</th>
                    <th className="text-right px-4 py-2.5">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.weekStart} className="border-t border-gray-100">
                      <td className="px-4 py-2 text-gray-800">{r.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.report.baseline.score.toLocaleString()} → {r.report.optimized.score.toLocaleString()}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.report.changedPlaces} / {r.report.totalPlaces}</td>
                      <td className="px-4 py-2 text-right">
                        {r.report.verdict === 'better' ? <span className="font-semibold text-emerald-700">Improved</span>
                          : r.report.verdict === 'equal' ? <span className="text-gray-500">Already optimal</span>
                          : <span className="text-amber-700">Keep current</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* notes and solver */}
          <div className="text-xs text-gray-600 space-y-1.5">
            {Array.from(new Set(results.flatMap((r) => r.report.notes))).map((n) => <p key={n} className="m-0">• {n}</p>)}
            <p className="m-0">
              • Both timetables were scored by the same formula under the current settings. Lower score is better (weights favour: places filled, then fairness, then shift quality).{' '}
              {results.every((r) => r.report.solver.optimal)
                ? 'Dr. Mo Optimization proved that no better timetable exists under these rules.'
                : 'Best timetable found within the time limit; a longer limit may find a little more.'}
            </p>
          </div>

          {/* apply */}
          {apply === 'done' ? (
            <Banner tone="good" icon={CheckCircle2}>
              <strong>Saved.</strong> The optimized timetable replaced the current one for {applied} week(s). A restore point was taken first.
            </Banner>
          ) : (
            improvable.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {apply !== 'confirm' && apply !== 'saving' ? (
                  <>
                    <button type="button" onClick={() => setApply('confirm')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm">
                      <Sparkles className="w-4 h-4" /> Use the optimized timetable
                    </button>
                    <span className="text-xs text-gray-500">{improvable.length} improved week(s) would be replaced; the rest stay untouched.</span>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-gray-700 flex-1 min-w-[16rem] m-0">
                      This replaces the saved assignments and reserves of {improvable.length} week(s) with the optimized ones. A restore point is taken first, so it can be undone from History.
                    </p>
                    <button type="button" onClick={useOptimized} disabled={apply === 'saving'} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60">
                      {apply === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Replace now
                    </button>
                    <button type="button" onClick={() => setApply('idle')} disabled={apply === 'saving'} className="px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
                  </>
                )}
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
