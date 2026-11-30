'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OptimizerReport } from '@/lib/optimizer/types';

// Shared logic of the Dr. Mo Optimization screens (the Auto-Assign page panel and the schedule-screen window):
// is it available, run it week by week, and save the optimized timetable of the improved weeks.

export interface WeekResult {
  weekStart: string;
  label: string;
  report: OptimizerReport;
  optimized: { assignments: unknown[]; reserves: unknown[] } | null;
}

export type DrMoStatus =
  | { state: 'loading' }
  | { state: 'hidden' } // not a super administrator, or not the local version
  | { state: 'setup'; reason: string }
  | { state: 'ready' };

export type ApplyState = 'idle' | 'confirm' | 'saving' | 'done';

export const weekLabel = (w: string) =>
  `Week of ${new Date(`${w}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} (Saturday)`;

/** Is Dr. Mo Optimization usable here? (a super administrator on the local version with the engine set up) */
export async function fetchDrMoStatus(): Promise<DrMoStatus> {
  try {
    const res = await fetch('/api/assignments/optimizer/status', { cache: 'no-store' });
    if (!res.ok) return { state: 'hidden' };
    const j = await res.json();
    if (!j.supported) return { state: 'hidden' };
    return j.available ? { state: 'ready' } : { state: 'setup', reason: j.reason || 'The optimization engine is not set up yet.' };
  } catch {
    return { state: 'hidden' };
  }
}

/** Only the availability, for screens that just need to know whether to show the button */
export function useDrMoAvailability(): DrMoStatus {
  const [status, setStatus] = useState<DrMoStatus>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    fetchDrMoStatus().then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, []);
  return status;
}

export function useDrMo(onApplied?: () => void) {
  const [status, setStatus] = useState<DrMoStatus>({ state: 'loading' });
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, elapsed: 0 });
  const [results, setResults] = useState<WeekResult[] | null>(null);
  const [error, setError] = useState('');
  const [apply, setApply] = useState<ApplyState>('idle');
  const [applied, setApplied] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    setStatus({ state: 'loading' });
    setStatus(await fetchDrMoStatus());
  }, []);

  useEffect(() => {
    loadStatus();
    return () => {
      if (timer.current) clearInterval(timer.current);
      controller.current?.abort();
    };
  }, [loadStatus]);

  const run = useCallback(async (weeks: string[], limitSec: number) => {
    if (weeks.length === 0) return;
    setRunning(true); setResults(null); setError(''); setApply('idle');
    setProgress({ done: 0, total: weeks.length, elapsed: 0 });
    const started = Date.now();
    timer.current = setInterval(() => setProgress((p) => ({ ...p, elapsed: Math.round((Date.now() - started) / 1000) })), 500);
    controller.current = new AbortController();
    const collected: WeekResult[] = [];
    try {
      for (const week of weeks) {
        const res = await fetch('/api/assignments/optimizer/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ weekStart: week, assignmentScope: 'all', timeLimitSec: limitSec }),
          signal: controller.current.signal,
        });
        const j = await res.json();
        if (!res.ok || !j.success) throw new Error(`${weekLabel(week)}: ${j.error || 'the optimization run failed.'}`);
        collected.push({ weekStart: week, label: j.label, report: j.report, optimized: j.optimized });
        setProgress((p) => ({ ...p, done: collected.length }));
      }
      setResults(collected);
    } catch (e: any) {
      setError(e?.name === 'AbortError' ? 'Stopped.' : e?.message || 'The optimization run failed.');
      if (collected.length > 0) setResults(collected);
    } finally {
      if (timer.current) clearInterval(timer.current);
      setRunning(false);
    }
  }, []);

  const stop = useCallback(() => controller.current?.abort(), []);

  const improvable = useMemo(
    () => (results || []).filter((r) => r.optimized && r.report.verdict === 'better'),
    [results]
  );

  const useOptimized = useCallback(async () => {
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
      onApplied?.();
    } catch (e: any) {
      setError(`${e?.message || 'The timetable could not be saved.'}${done > 0 ? ` (${done} week(s) were saved before this problem.)` : ''}`);
      setApply('idle');
      if (done > 0) onApplied?.();
    }
  }, [improvable, onApplied]);

  const reset = useCallback(() => { setResults(null); setError(''); setApply('idle'); }, []);

  return { status, loadStatus, running, progress, results, error, apply, setApply, applied, improvable, run, stop, useOptimized, reset };
}
