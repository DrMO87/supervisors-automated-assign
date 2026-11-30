import type { Assignment, ExamSession, PeriodFreeStaff, Room, Staff } from '@/types/database.types';
import {
  allocateReserveStaff,
  batchAssign,
  type AutoAssignConfig,
  type ReserveAssignment,
} from '@/lib/algorithms/auto-assignment';
import { prepareContext, roleKind, type OptContext } from './context';
import { evaluateTimetable } from './evaluate';
import { buildSolverModel } from './model-builder';
import { buildReport, decideVerdict } from './report';
import { analyzeShortages } from './shortage';
import type { OptimizerReport, SolverModel, SolverResult } from './types';

export interface WeekData {
  /** unlocked sessions of the week (the standard engine's own input) */
  sessions: ExamSession[];
  /** available staff, already enriched with allowed buildings */
  staff: Staff[];
  rooms: Room[];
  config: AutoAssignConfig;
  /** every saved assignment of the week */
  existing: Assignment[];
  /** every saved reserve of the week */
  reserves: PeriodFreeStaff[];
  scope: { onlyOral?: boolean; onlyFinal?: boolean; onlyMidterm?: boolean };
}

export interface SlimAssignment {
  exam_session_id: string;
  staff_id: string;
  role: 'Exam_Supervisor' | 'Assistant' | 'Committees_Supervisor';
}

export interface OptimizeOutput {
  report: OptimizerReport;
  /** the optimized timetable, ready to be saved; null when the solver found nothing */
  optimized: { assignments: SlimAssignment[]; reserves: ReserveAssignment[] } | null;
}

type Solve = (model: SolverModel) => Promise<SolverResult>;

/** Cumulative duties per person outside the optimised scope, as the engine's starting score */
function startingScores(staff: Staff[], fixedOthers: Assignment[], ctx: OptContext): Staff[] {
  const slots = new Map<string, Set<number>>();
  for (const a of fixedOthers) {
    const slot = ctx.slotOfSession.get(a.exam_session_id);
    if (slot === undefined) continue;
    if (!slots.has(a.staff_id)) slots.set(a.staff_id, new Set());
    slots.get(a.staff_id)!.add(slot);
  }
  return staff.map((s) => ({ ...s, current_score: slots.get(s.id)?.size || 0, free_staff_score: 0 }));
}

const reserveSessions = (sessions: ExamSession[], onlyMidterm?: boolean) =>
  onlyMidterm ? sessions.filter((s) => !s.exam_type?.toLowerCase().includes('oral')) : sessions;

export async function optimizeWeek(
  data: WeekData,
  opts: { timeLimitSec: number; solve: Solve }
): Promise<OptimizeOutput> {
  const ctx = prepareContext({ sessions: data.sessions, staff: data.staff, rooms: data.rooms, config: data.config, scope: data.scope });
  const inScope = ctx.inScopeSessionIds;
  const visible = new Set(data.sessions.map((s) => s.id));

  const savedInScope = data.existing.filter((a) => inScope.has(a.exam_session_id));
  const fixedOthers = data.existing.filter((a) => !inScope.has(a.exam_session_id) && visible.has(a.exam_session_id));
  const staffBase = startingScores(data.staff, fixedOthers, ctx);

  // ── the current timetable: the saved one, or a fresh run of the standard engine if nothing is saved ──
  let baseline: Assignment[] = savedInScope;
  let baselineReserves: Array<{ staff_id: string }> = data.reserves;
  let source: 'saved' | 'fresh' = 'saved';
  if (baseline.length === 0) {
    const fresh = batchAssign(
      data.sessions, staffBase, fixedOthers, data.config, data.rooms, [],
      data.scope.onlyOral, data.scope.onlyFinal, data.scope.onlyMidterm
    );
    baseline = fresh.assignments;
    baselineReserves = allocateReserveStaff(reserveSessions(data.sessions, data.scope.onlyMidterm), staffBase, [...fixedOthers, ...baseline], data.config);
    source = 'fresh';
  }
  const manual = baseline.filter((a) => a.is_manual_override);

  const built = buildSolverModel({ ctx, baseline, fixedOthers, manual, timeLimitSec: opts.timeLimitSec });
  const before = evaluateTimetable(ctx, built.model, [...fixedOthers, ...baseline]);

  const solved = await opts.solve(built.model);
  const picks = solved.picks || [];

  if (picks.length === 0 && built.stats.places > 0) {
    const report = buildReport({
      verdict: solved.status === 'INFEASIBLE' ? 'infeasible' : 'unknown',
      before, after: before, solver: solved, baselineSource: source,
      baselineRows: baseline.length, optimizedRows: baseline.length,
      baselineReserves: baselineReserves.length, optimizedReserves: baselineReserves.length,
      changedPlaces: 0, totalPlaces: built.stats.places, extraNotes: [],
    });
    return { report, optimized: null };
  }

  // ── translate the solver's picks into assignment rows (every session of a room group gets the same people) ──
  const rows: SlimAssignment[] = [];
  const hintSet = new Set(built.model.hint.map(([p, s]) => `${p}|${s}`));
  let changed = 0;
  for (const [p, s] of picks) {
    const meta = built.meta[p];
    if (!hintSet.has(`${p}|${s}`)) changed++;
    for (const gid of meta.groupIds) {
      const group = ctx.groups.find((g) => g.id === gid);
      if (!group) continue;
      for (const sid of group.sessionIds) {
        rows.push({
          exam_session_id: sid,
          staff_id: ctx.staff[s].id,
          role: meta.role === 'head' ? 'Exam_Supervisor' : meta.role === 'cs' ? 'Committees_Supervisor' : 'Assistant',
        });
      }
    }
  }

  const afterRows = [...fixedOthers, ...rows] as Assignment[];
  const after = evaluateTimetable(ctx, built.model, afterRows);

  // Reserves are allocated again on the optimized timetable, exactly like the standard run does after assigning
  const optimizedReserves: ReserveAssignment[] = data.scope.onlyOral
    ? []
    : allocateReserveStaff(reserveSessions(data.sessions, data.scope.onlyMidterm), staffBase, afterRows, data.config);

  const notes: string[] = [];
  if (source === 'fresh') notes.push('No timetable is saved for this week yet, so it was compared with a fresh run of the standard engine.');
  if (rows.some((r) => r.role === 'Committees_Supervisor')) {
    notes.push('The blocks of rooms given to each Committees Supervisor are kept as the standard engine formed them; only who covers each block was re-decided.');
  }
  if (manual.length > 0) notes.push(`${manual.length} manually edited assignment(s) were kept in place.`);
  const keptManual = new Set(rows.map((r) => `${r.exam_session_id}|${r.staff_id}`));
  const lost = manual.filter((a) => roleKind(a.role) !== 'committees' && !keptManual.has(`${a.exam_session_id}|${a.staff_id}`)).length;
  if (lost > 0) notes.push(`${lost} manual assignment(s) no longer match a place the room needs and were not carried over.`);
  if (built.stats.pruned) notes.push('This week is very large, so the search looked at a shortlist of candidates for each place.');
  if (fixedOthers.length > 0) notes.push(`${fixedOthers.length} duties outside this run (for example oral exams) were kept and respected.`);

  const verdict = decideVerdict(before, after, solved, picks.length);
  const shortage = analyzeShortages(ctx, built.model, after.unfilled);
  const report = buildReport({
    verdict, before, after, solver: solved, baselineSource: source,
    unstaffed: shortage.unstaffed, shortages: shortage.shortages, suggestions: shortage.suggestions,
    baselineRows: baseline.length, optimizedRows: rows.length,
    baselineReserves: baselineReserves.length, optimizedReserves: optimizedReserves.length,
    changedPlaces: changed, totalPlaces: built.stats.places, extraNotes: notes,
  });

  return { report, optimized: { assignments: rows, reserves: optimizedReserves } };
}

/**
 * Re-checks a timetable sent back by the browser before it is saved. It may not break more hard rules than the
 * timetable it replaces (the saved one can already break some, e.g. after a health restriction was added later).
 */
export function validateOptimizedRows(data: WeekData, rows: SlimAssignment[]): { ok: boolean; hardViolations: number; baselineHardViolations: number; shortPlaces: number; baselineShortPlaces: number; examples: string[] } {
  const ctx = prepareContext({ sessions: data.sessions, staff: data.staff, rooms: data.rooms, config: data.config, scope: data.scope });
  const visible = new Set(data.sessions.map((s) => s.id));
  const fixedOthers = data.existing.filter((a) => !ctx.inScopeSessionIds.has(a.exam_session_id) && visible.has(a.exam_session_id));
  const saved = data.existing.filter((a) => ctx.inScopeSessionIds.has(a.exam_session_id));
  const built = buildSolverModel({ ctx, baseline: saved, fixedOthers, manual: [], timeLimitSec: 5 });
  const after = evaluateTimetable(ctx, built.model, [...fixedOthers, ...(rows as unknown as Assignment[])]);
  const before = evaluateTimetable(ctx, built.model, [...fixedOthers, ...saved]);
  return {
    // never save a timetable that breaks more rules, or leaves more places empty, than the one it replaces
    ok: after.hardViolations <= before.hardViolations && after.shortPlaces <= before.shortPlaces,
    hardViolations: after.hardViolations,
    baselineHardViolations: before.hardViolations,
    shortPlaces: after.shortPlaces,
    baselineShortPlaces: before.shortPlaces,
    examples: after.examples.hard,
  };
}