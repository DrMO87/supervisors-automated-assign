'use client';

import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, Sparkles } from 'lucide-react';
import type { CriterionRow, OptimizerVerdict } from '@/lib/optimizer/types';
import type { ApplyState, WeekResult } from './use-dr-mo';

// The before/after report of Dr. Mo Optimization, shared by the Auto-Assign page and the schedule screen.

const GROUPS: Array<{ key: CriterionRow['group']; title: string }> = [
  { key: 'rules', title: 'Rules that must never be broken' },
  { key: 'coverage', title: 'Coverage' },
  { key: 'quality', title: 'Shift quality' },
  { key: 'fairness', title: 'Fairness between colleagues' },
  { key: 'info', title: 'For information' },
];

type CohortAgg = { cohort: string; count: number; bMin: number; bMax: number; bSpread: number; aMin: number; aMax: number; aSpread: number };

/** Adds the per-week reports into one table (counts add up; "largest gap" takes the worst week) */
function combine(results: WeekResult[]): { rows: CriterionRow[]; cohorts: CohortAgg[] } {
  const rows = results[0].report.rows.map((r) => {
    const all = results.map((x) => x.report.rows.find((y) => y.key === r.key)!);
    const worst = r.key === 'largest';
    const f = (pick: (c: CriterionRow) => number) => Number((worst ? Math.max(...all.map(pick)) : all.reduce((n, c) => n + pick(c), 0)).toFixed(2));
    return { ...r, before: f((c) => c.before), after: f((c) => c.after) };
  });
  const map = new Map<string, CohortAgg>();
  for (const res of results) {
    for (const c of res.report.cohorts) {
      const cur = map.get(c.cohort);
      const next: CohortAgg = { cohort: c.cohort, count: c.count, bMin: c.beforeMin, bMax: c.beforeMax, bSpread: c.beforeSpread, aMin: c.afterMin, aMax: c.afterMax, aSpread: c.afterSpread };
      if (!cur || c.beforeSpread > cur.bSpread || c.afterSpread > cur.aSpread) {
        map.set(c.cohort, cur ? {
          cohort: c.cohort, count: Math.max(cur.count, c.count),
          bMin: c.beforeSpread >= cur.bSpread ? c.beforeMin : cur.bMin, bMax: c.beforeSpread >= cur.bSpread ? c.beforeMax : cur.bMax, bSpread: Math.max(cur.bSpread, c.beforeSpread),
          aMin: c.afterSpread >= cur.aSpread ? c.afterMin : cur.aMin, aMax: c.afterSpread >= cur.aSpread ? c.afterMax : cur.aMax, aSpread: Math.max(cur.aSpread, c.afterSpread),
        } : next);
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
  if (after < before) return 'better';
  if (after > before) return 'worse';
  return 'equal';
};

export function Banner({ tone, icon: Icon, children }: { tone: 'good' | 'warn' | 'info' | 'bad'; icon: typeof Info; children: React.ReactNode }) {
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
  const diff = Number((after - before).toFixed(2));
  return <span className={after < before ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>{diff > 0 ? `+${diff}` : diff}</span>;
}

export function OptimizationResults(props: {
  results: WeekResult[];
  improvable: WeekResult[];
  apply: ApplyState;
  applied: number;
  onAsk: () => void;
  onCancel: () => void;
  onUse: () => void;
  /** extra buttons shown next to "Use the optimized timetable" (e.g. "Keep current") */
  extraActions?: React.ReactNode;
}) {
  const { results, improvable, apply, applied } = props;
  const combined = useMemo(() => combine(results), [results]);
  const verdict = verdictOf(results);
  const stillOpen = combined.rows.filter((r) => !r.infoOnly && r.after > 0 && !['largest', 'spreadSum', 'imbalance'].includes(r.key));
  const better = combined.rows.filter((r) => !r.infoOnly && r.after < r.before);

  return (
    <div className="space-y-5">
      {verdict === 'better' && (
        <Banner tone="good" icon={CheckCircle2}>
          <strong>Dr. Mo Optimization found a better timetable.</strong>{' '}
          {results.reduce((n, r) => n + r.report.changedPlaces, 0)} of {results.reduce((n, r) => n + r.report.totalPlaces, 0)} places changed hands.
          {combined.rows.find((r) => r.key === 'hard')!.after > 0 && ' Some rule breaks of the current timetable could not be removed (not enough eligible staff).'}
        </Banner>
      )}
      {verdict === 'equal' && <Banner tone="info" icon={Info}><strong>The current timetable is already as good as the engine can make it.</strong> Keeping it is fine.</Banner>}
      {verdict === 'worse' && <Banner tone="warn" icon={Info}><strong>The current timetable is better under these rules.</strong> Keep it, or try a longer time limit.</Banner>}
      {verdict === 'infeasible' && <Banner tone="warn" icon={AlertTriangle}><strong>No timetable can satisfy every hard rule together for this week.</strong> The available staff are not enough for the rooms and rules as set.</Banner>}
      {verdict === 'unknown' && <Banner tone="warn" icon={Info}>No timetable was found within the time limit. Try a longer limit.</Banner>}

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

      {/* rooms that cannot be staffed without bending a role */}
      {(() => {
        const rooms = results.flatMap((r) => r.report.unstaffed || []);
        const shortages = results.flatMap((r) => r.report.shortages || []);
        const suggestions = Array.from(new Set(results.flatMap((r) => r.report.suggestions || [])));
        if (rooms.length === 0) return null;
        const heads = rooms.reduce((n, u) => n + u.missingHeads, 0);
        const assists = rooms.reduce((n, u) => n + u.missingAssistants, 0);
        return (
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-amber-900 m-0">
                {rooms.length} room{rooms.length > 1 ? 's' : ''} cannot be fully staffed without bending a role
              </h3>
              <p className="text-sm text-amber-900 mt-1 mb-0">
                Roles are never changed (a chemist is never an Exam Supervisor, a Teaching Assistant is never an Invigilator), so these places stay empty instead:
                {' '}<strong>{heads}</strong> Exam Supervisor place{heads === 1 ? '' : 's'}{assists > 0 && <> and <strong>{assists}</strong> Invigilator place{assists === 1 ? '' : 's'}</>}.
              </p>
            </div>

            {shortages.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-amber-100/60 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                      <th className="text-left px-3 py-2">Period</th>
                      <th className="text-right px-3 py-2">Rooms need (Exam Supervisors)</th>
                      <th className="text-right px-3 py-2">Available with the role</th>
                      <th className="text-right px-3 py-2">Rooms need (Invigilators)</th>
                      <th className="text-right px-3 py-2">Available with the role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortages.map((s) => (
                      <tr key={`${s.date}-${s.period}`} className="border-t border-amber-100">
                        <td className="px-3 py-1.5 text-gray-800">{s.date} · Period {s.period}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{s.needHeads}</td>
                        <td className={`px-3 py-1.5 text-right tabular-nums ${s.eligibleHeads < s.needHeads ? 'font-bold text-red-600' : ''}`}>{s.eligibleHeads}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{s.needAssistants}</td>
                        <td className={`px-3 py-1.5 text-right tabular-nums ${s.eligibleAssistants < s.needAssistants ? 'font-bold text-red-600' : ''}`}>{s.eligibleAssistants}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="px-3 py-1.5 text-[11px] text-gray-500 border-t border-amber-100 m-0">
                  &quot;Available&quot; counts people with the right role who are not off that day. Some of them are still unusable for a given room because they are on duty elsewhere, at their weekly days limit, or would have to run between buildings.
                </p>
              </div>
            )}

            {suggestions.length > 0 && (
              <div>
                <h4 className="text-sm font-bold text-amber-900 mb-1">How to close the gaps</h4>
                <ul className="text-sm text-amber-900 space-y-1.5 list-disc pl-5 m-0">
                  {suggestions.map((s) => <li key={s}>{s}</li>)}
                </ul>
              </div>
            )}

            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-amber-900">Show the {rooms.length} room{rooms.length > 1 ? 's' : ''}</summary>
              <ul className="mt-2 space-y-0.5 text-gray-800 columns-1 sm:columns-2">
                {rooms.slice(0, 120).map((u, i) => (
                  <li key={`${u.date}-${u.period}-${u.room}-${i}`} className="text-xs">
                    {u.date} · P{u.period} · {u.room} — missing {[u.missingHeads > 0 && `${u.missingHeads} Exam Supervisor`, u.missingAssistants > 0 && `${u.missingAssistants} Invigilator`].filter(Boolean).join(' + ')}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        );
      })()}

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
          <p className="px-4 py-2 text-xs text-gray-500 border-t border-gray-100">Shifts per person (one shift = one period). Only people who could work that week are counted. With several weeks, the week with the largest gap is shown.</p>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <h3 className="text-sm font-bold text-emerald-900 mb-2">Problems that got better</h3>
          {better.length > 0
            ? <ul className="text-sm text-emerald-900 space-y-1 list-disc pl-5">{better.map((r) => <li key={r.key}>{r.label}: {r.before} → {r.after}</li>)}</ul>
            : <p className="text-sm text-emerald-900">Nothing could be improved further.</p>}
        </div>
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
          <h3 className="text-sm font-bold text-gray-800 mb-2">Still open after optimization</h3>
          {stillOpen.length > 0
            ? <ul className="text-sm text-gray-700 space-y-1 list-disc pl-5">{stillOpen.map((r) => <li key={r.key}>{r.label}: {r.after}</li>)}</ul>
            : <p className="text-sm text-gray-700">Nothing — every checked problem is at zero.</p>}
        </div>
      </div>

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

      <div className="text-xs text-gray-600 space-y-1.5">
        {Array.from(new Set(results.flatMap((r) => r.report.notes))).map((n) => <p key={n} className="m-0">• {n}</p>)}
        <p className="m-0">
          • Both timetables were scored by the same formula under the current settings (lower is better). It weighs, in this order: places filled, rule breaks, staff running between buildings, staff outside their role, fairness, then shift quality.{' '}
          {results.every((r) => r.report.solver.optimal)
            ? 'Dr. Mo Optimization proved that no better timetable exists under these rules.'
            : 'Best timetable found within the time limit; a longer limit may find a little more.'}
        </p>
      </div>

      {apply === 'done' ? (
        <Banner tone="good" icon={CheckCircle2}>
          <strong>Saved.</strong> The optimized timetable replaced the current one for {applied} week(s). A restore point was taken first.
        </Banner>
      ) : (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {improvable.length > 0 && (apply !== 'confirm' && apply !== 'saving' ? (
            <>
              <button type="button" onClick={props.onAsk} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm">
                <Sparkles className="w-4 h-4" /> Use the optimized timetable
              </button>
              <span className="text-xs text-gray-500">{improvable.length} improved week(s) would be replaced; the rest stay untouched.</span>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-700 flex-1 min-w-[16rem] m-0">
                This replaces the saved assignments and reserves of {improvable.length} week(s) with the optimized ones. A restore point is taken first, so it can be undone from History.
              </p>
              <button type="button" onClick={props.onUse} disabled={apply === 'saving'} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60">
                {apply === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Replace now
              </button>
              <button type="button" onClick={props.onCancel} disabled={apply === 'saving'} className="px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancel</button>
            </>
          ))}
          {props.extraActions}
        </div>
      )}
    </div>
  );
}
