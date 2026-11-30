import type {
  CohortRow,
  CriterionRow,
  OptimizerReport,
  OptimizerVerdict,
  SolverResult,
  TimetableMetrics,
} from './types';

const hours = (units15: number) => Number((units15 / 4).toFixed(1));

/** The before/after table. Lower is better in every row except the info rows. */
export function buildCriteria(before: TimetableMetrics, after: TimetableMetrics): CriterionRow[] {
  return [
    { key: 'hard', group: 'rules', label: 'Hard-rule violations', hint: 'Double booking, days off, health-room limits, weekly days limit. Must be zero.', before: before.hardViolations, after: after.hardViolations },
    { key: 'short', group: 'coverage', label: 'Places without a person of the right role', hint: 'Exam Supervisors or Invigilators a room needs but cannot get, because roles are never bent.', before: before.shortPlaces, after: after.shortPlaces },
    { key: 'acting', group: 'rules', label: 'Staff placed outside their role (never allowed)', hint: 'A chemist or invigilator as Exam Supervisor, or a Teaching Assistant as Invigilator.', before: before.actingPlacements, after: after.actingPlacements },
    { key: 'newhead', group: 'quality', label: 'This year\'s newer staff placed as Exam Supervisor', hint: 'Staff with three- or four-part names joined this year; they are kept off Exam Supervisor places when another solution exists.', before: before.newStaffAsHead, after: after.newStaffAsHead },
    { key: 'cons', group: 'quality', label: 'Back-to-back shifts (adjacent periods)', before: before.consecutiveShifts, after: after.consecutiveShifts },
    { key: 'xb', group: 'quality', label: 'Back-to-back shifts in two different buildings', hint: 'Shifts 15 minutes apart or less, in different buildings.', before: before.crossBuildingMoves, after: after.crossBuildingMoves },
    { key: 'daily', group: 'quality', label: 'Shifts above the daily limit', before: before.extraDailyShifts, after: after.extraDailyShifts },
    { key: 'hours', group: 'quality', label: 'Hours above the preferred weekly hours', before: hours(before.overHours15), after: hours(after.overHours15) },
    { key: 'feeding', group: 'quality', label: 'Feeding mothers above their day allowance', before: before.feedingOver, after: after.feedingOver },
    { key: 'cohortsAbove', group: 'fairness', label: 'Peer groups above the workload-spread cap', hint: 'A peer group is Chemists, Demonstrators, Teaching Assistants or Lecturers.', before: before.cohortsAboveCap, after: after.cohortsAboveCap },
    { key: 'largest', group: 'fairness', label: 'Largest workload gap inside a peer group', hint: 'Most shifts minus fewest shifts among people of the same peer group.', before: before.largestSpread, after: after.largestSpread },
    { key: 'spreadSum', group: 'fairness', label: 'Total workload gap (all peer groups)', before: before.spreadSum, after: after.spreadSum },
    { key: 'imbalance', group: 'fairness', label: 'Workload imbalance (standard deviation)', before: before.imbalance, after: after.imbalance },
    { key: 'days', group: 'info', label: 'Working days used (all staff)', hint: 'Fewer days on campus is better, but this is a preference only.', before: before.staffDays, after: after.staffDays, infoOnly: true },
  ];
}

export function buildCohortRows(before: TimetableMetrics, after: TimetableMetrics): CohortRow[] {
  const names = Array.from(new Set([...before.cohorts.map((c) => c.cohort), ...after.cohorts.map((c) => c.cohort)]));
  return names.map((name) => {
    const b = before.cohorts.find((c) => c.cohort === name);
    const a = after.cohorts.find((c) => c.cohort === name);
    return {
      cohort: name,
      count: a?.count ?? b?.count ?? 0,
      beforeMin: b?.min ?? 0,
      beforeMax: b?.max ?? 0,
      beforeSpread: b?.spread ?? 0,
      afterMin: a?.min ?? 0,
      afterMax: a?.max ?? 0,
      afterSpread: a?.spread ?? 0,
    };
  });
}

export function decideVerdict(before: TimetableMetrics, after: TimetableMetrics, solver: SolverResult, picks: number): OptimizerVerdict {
  if (solver.status === 'INFEASIBLE') return 'infeasible';
  if (picks === 0 && solver.status !== 'OPTIMAL' && solver.status !== 'FEASIBLE') return 'unknown';
  // A timetable that leaves more places empty than the current one is never an improvement, whatever else it fixes.
  if (after.shortPlaces > before.shortPlaces) return 'worse';
  if (after.hardViolations > before.hardViolations) return 'worse';
  if (after.score < before.score) return 'better';
  if (after.score > before.score) return 'worse';
  return 'equal';
}

export function buildReport(args: {
  verdict: OptimizerVerdict;
  before: TimetableMetrics;
  after: TimetableMetrics;
  solver: SolverResult;
  baselineSource: 'saved' | 'fresh';
  baselineRows: number;
  optimizedRows: number;
  baselineReserves: number;
  optimizedReserves: number;
  changedPlaces: number;
  totalPlaces: number;
  extraNotes: string[];
  unstaffed?: OptimizerReport['unstaffed'];
  shortages?: OptimizerReport['shortages'];
  suggestions?: string[];
}): OptimizerReport {
  const { before, after, solver } = args;
  const rows = buildCriteria(before, after);
  const judged = rows.filter((r) => !r.infoOnly);

  const solved = judged.filter((r) => r.after < r.before).map((r) => `${r.label}: ${r.before} → ${r.after}`);
  const worse = judged.filter((r) => r.after > r.before).map((r) => `${r.label}: ${r.before} → ${r.after}`);
  const remaining = judged.filter((r) => r.after > 0 && r.key !== 'largest' && r.key !== 'spreadSum' && r.key !== 'imbalance')
    .map((r) => `${r.label}: ${r.after}`);

  const notes = [...args.extraNotes];
  if (worse.length > 0) notes.push(`Traded off to improve the bigger problems: ${worse.join('; ')}.`);

  const gapPct = solver.objective && solver.bound !== undefined && solver.objective > 0
    ? Number((((solver.objective - solver.bound) / solver.objective) * 100).toFixed(2))
    : null;

  return {
    verdict: args.verdict,
    unstaffed: args.unstaffed || [],
    shortages: args.shortages || [],
    suggestions: args.suggestions || [],
    rows,
    cohorts: buildCohortRows(before, after),
    baseline: { score: before.score, assignmentRows: args.baselineRows, reserveCount: args.baselineReserves, source: args.baselineSource },
    optimized: { score: after.score, assignmentRows: args.optimizedRows, reserveCount: args.optimizedReserves },
    changedPlaces: args.changedPlaces,
    totalPlaces: args.totalPlaces,
    solver: { status: solver.status, optimal: solver.status === 'OPTIMAL', wallS: solver.wallS, workers: solver.workers, gapPct },
    solved,
    remaining,
    notes,
  };
}
