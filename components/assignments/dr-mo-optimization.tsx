'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Info, Loader2, Play, RefreshCw, Sparkles, Square } from 'lucide-react';
import { Banner, OptimizationResults } from './dr-mo-results';
import { useDrMo, weekLabel } from './use-dr-mo';

// "Dr. Mo Optimization" panel of the Auto-Assign page: an optional step AFTER the standard auto-assignment.
// Super administrators only, local version only. Nothing is saved unless the user presses "Use the optimized timetable".

const LIMITS = [
  { v: 30, label: '30 seconds' },
  { v: 60, label: '1 minute' },
  { v: 120, label: '2 minutes' },
  { v: 300, label: '5 minutes' },
  { v: 600, label: '10 minutes' },
];

export function DrMoOptimization({ weeks, onApplied }: { weeks: string[]; onApplied: () => void }) {
  const dr = useDrMo(onApplied);
  const [weekSel, setWeekSel] = useState<string>('all');
  const [limit, setLimit] = useState(60);
  const targets = useMemo(() => (weekSel === 'all' ? weeks : [weekSel]), [weekSel, weeks]);
  const { status, running, progress, results, error } = dr;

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
            Run this after the standard assignment. It looks at the whole week at once, keeps every room&apos;s staffing requirement,
            and re-decides who fills each place to make the workload fairer, the shifts better and staff running between buildings fewer.
            You see exactly what changed before anything is saved.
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
          <button type="button" onClick={dr.loadStatus} className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100">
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
              <button type="button" onClick={() => dr.run(targets, limit)} disabled={targets.length === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50">
                <Play className="w-4 h-4 fill-current" /> Run Dr. Mo Optimization
              </button>
            ) : (
              <button type="button" onClick={dr.stop} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">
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

      {results && results.length > 0 && (
        <OptimizationResults
          results={results}
          improvable={dr.improvable}
          apply={dr.apply}
          applied={dr.applied}
          onAsk={() => dr.setApply('confirm')}
          onCancel={() => dr.setApply('idle')}
          onUse={dr.useOptimized}
        />
      )}
    </section>
  );
}
