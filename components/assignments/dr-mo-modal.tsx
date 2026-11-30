'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Play, Sparkles, Square, X } from 'lucide-react';
import { Banner, OptimizationResults } from './dr-mo-results';
import { useDrMo, weekLabel } from './use-dr-mo';

// Dr. Mo Optimization as a window on the schedule screen. Opened from its button, or automatically right after
// "Auto-Assign" finishes (`autoRun`), it optimizes the week on screen and shows the before/after report.

const LIMITS = [
  { v: 30, label: '30 seconds' },
  { v: 60, label: '1 minute' },
  { v: 120, label: '2 minutes' },
  { v: 300, label: '5 minutes' },
];

export function DrMoModal(props: {
  open: boolean;
  /** Saturday (YYYY-MM-DD) of the week on screen */
  weekStart: string;
  /** start the run as soon as the window opens (used right after Auto-Assign) */
  autoRun?: boolean;
  /** shown above the run controls, e.g. "Auto-assignment finished: ..." */
  intro?: string;
  onClose: (applied: boolean) => void;
}) {
  const { open, weekStart, autoRun, intro, onClose } = props;
  const [limit, setLimit] = useState(60);
  const appliedRef = useRef(false);
  const dr = useDrMo(() => { appliedRef.current = true; });
  const startedFor = useRef<string | null>(null);

  // reset when the window is closed
  useEffect(() => {
    if (!open) { startedFor.current = null; appliedRef.current = false; dr.reset(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // automatic run right after Auto-Assign
  useEffect(() => {
    if (open && autoRun && dr.status.state === 'ready' && startedFor.current !== weekStart) {
      startedFor.current = weekStart;
      dr.run([weekStart], limit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoRun, dr.status.state, weekStart]);

  if (!open) return null;
  const { status, running, progress, results, error } = dr;
  const close = () => { if (running) dr.stop(); onClose(appliedRef.current); };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8" role="dialog" aria-modal="true" aria-labelledby="dr-mo-modal-title">
      <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start gap-3 border-b border-gray-100 p-5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="dr-mo-modal-title" className="text-lg font-bold text-gray-900">Dr. Mo Optimization</h2>
            <p className="text-sm text-gray-600 mt-0.5">{weekLabel(weekStart)}</p>
          </div>
          <button type="button" onClick={close} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          {intro && <Banner tone="good" icon={Sparkles}>{intro}</Banner>}

          {status.state === 'loading' && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Checking the optimization engine…</p>}
          {status.state === 'setup' && <Banner tone="warn" icon={AlertTriangle}><strong>Not set up on this computer yet.</strong> {status.reason} See the Auto-Assign page for the one-time setup.</Banner>}

          {status.state === 'ready' && !running && !results && (
            <div className="flex flex-wrap items-end gap-4">
              <p className="text-sm text-gray-600 flex-1 min-w-[16rem] m-0">
                Re-decides who fills each place over the whole week, keeping every room&apos;s staffing requirement, to make the workload fairer
                and reduce staff running between buildings. Nothing is saved until you accept it.
              </p>
              <label className="block">
                <span className="block text-xs font-medium text-gray-700 mb-1">Time limit</span>
                <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="border border-gray-300 rounded-md text-sm p-2">
                  {LIMITS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => dr.run([weekStart], limit)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm">
                <Play className="w-4 h-4 fill-current" /> Run Dr. Mo Optimization
              </button>
            </div>
          )}

          {running && (
            <div className="flex flex-wrap items-center gap-3" role="status">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
              <span className="text-sm text-gray-700 flex-1">Optimizing the week… {progress.elapsed}s elapsed (up to about {limit}s). It stops early when it proves nothing better exists.</span>
              <button type="button" onClick={dr.stop} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50"><Square className="w-3.5 h-3.5" /> Stop</button>
            </div>
          )}

          {error && <Banner tone="bad" icon={AlertTriangle}>{error}</Banner>}

          {results && results.length > 0 && (
            <OptimizationResults
              results={results}
              improvable={dr.improvable}
              apply={dr.apply}
              applied={dr.applied}
              onAsk={() => dr.setApply('confirm')}
              onCancel={() => dr.setApply('idle')}
              onUse={dr.useOptimized}
              extraActions={
                <button type="button" onClick={close} className="px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">
                  {dr.improvable.length > 0 ? 'Keep the current timetable' : 'Close'}
                </button>
              }
            />
          )}
          {dr.apply === 'done' && (
            <div className="flex justify-end">
              <button type="button" onClick={close} className="px-4 py-2.5 rounded-lg bg-gray-900 text-white text-sm font-semibold">Close and refresh the schedule</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
