// Dr. Mo Optimization: shared types.
//
// The optimization step runs AFTER the standard (greedy) engine. It takes the same sessions, staff and rules, keeps
// the same room-by-room staffing requirements, and re-decides WHO fills each place so that the whole timetable is
// fairer and has fewer soft-rule problems. The solver itself is a small Python program (optimizer/solve.py) that
// reads a SolverModel as JSON and answers with a SolverResult. Only the local version of the app runs it.

export type PositionRole = 'head' | 'assist' | 'cs';

export interface SolverStaff {
  id: string;
  cohort: string;
  /** most distinct working days this person may have in one academic week */
  maxDays: number;
  /** preferred weekly limit in 15-minute units */
  limit15: number;
  /** feeding mother: distinct days allowed before the preference is broken (-1 = not applicable) */
  feedAllow: number;
}

export interface SolverSlot {
  date: string;
  period: number;
  day: number;
  start: number;
  end: number;
  /** length in 15-minute units (rounded up) */
  dur15: number;
}

export interface SolverPosition {
  /** room group id (for a committees block: the first room of the block) */
  groupId: string;
  role: PositionRole;
  /** how many people the place needs in this role (always 1 for a committees block) */
  need: number;
  slot: number;
  building: string;
  room: string;
  /** real start / end in minutes (a back-to-back gap is measured between the actual exams) */
  start: number;
  end: number;
  /** [staff index, cost] cost 0 = allowed, 2 = a place the current timetable uses but the rules do not allow, 3 = the current timetable uses someone in a role that is not theirs */
  cands: Array<[number, number]>;
}

export interface SolverFixed {
  s: number;
  slot: number;
  building: string;
  start: number;
  end: number;
  /** true when this fixed duty is an Exam Supervisor (head) duty */
  head: boolean;
  /** a Committees Supervisor duty (never counts as running between buildings) */
  committees?: boolean;
}

export interface SolverWeights {
  short: number;
  /** someone placed in a role that is not theirs (never allowed; heavier than leaving the place empty) */
  roleViolation: number;
  /** a newer member of staff (three- or four-part name) placed as Exam Supervisor: avoided when possible */
  newAsHead: number;
  /** someone kept in a place the current rules do not allow (only ever from the current timetable) */
  violation: number;
  crossBuilding: number;
  capExcess: number;
  spread: number;
  consecutive: number;
  daily: number;
  daily2: number;
  hours: number;
  feeding: number;
  days: number;
}

export interface SolverModel {
  timeLimit: number;
  rules: {
    maxDailyShifts: number;
    consecutivePolicy: 'allow' | 'avoid' | 'strictly_prevent';
    spreadCap: number;
  };
  weights: SolverWeights;
  days: Array<{ date: string; week: string; slots: number[] }>;
  slots: SolverSlot[];
  /** slot pairs that overlap in time or start together: nobody can be in both */
  concurrent: Array<[number, number]>;
  /** slot pairs of the same day whose gap is 15 minutes or less (a before b) */
  tight: Array<[number, number]>;
  /** slot pairs of the same day in adjacent periods (a before b) */
  adjacent: Array<[number, number]>;
  staff: SolverStaff[];
  cohorts: Array<{ name: string; members: number[] }>;
  positions: SolverPosition[];
  fixed: SolverFixed[];
  /** [position, staff] pairs that must stay (manual overrides) */
  forced: Array<[number, number]>;
  /** [position, staff] pairs of the current timetable, used as the starting point */
  hint: Array<[number, number]>;
  /** most places that may stay empty in total (what the current timetable leaves empty); undefined = no limit */
  maxShort?: number;
  /** staff indexes of this year's newer staff (three- or four-part names) */
  newStaff?: number[];
}

export interface SolverResult {
  status: string; // OPTIMAL | FEASIBLE | INFEASIBLE | UNKNOWN | MODEL_INVALID
  /** [position, staff] picks */
  picks: Array<[number, number]>;
  objective?: number;
  bound?: number;
  wallS?: number;
  workers?: number;
  /** [seconds, objective] every time a better timetable was found */
  trace?: Array<[number, number]>;
  error?: string;
}

/** One row of the before/after comparison table. Lower is better in every row unless `higherIsBetter`. */
export interface CriterionRow {
  key: string;
  group: 'rules' | 'coverage' | 'quality' | 'fairness' | 'info';
  label: string;
  hint?: string;
  before: number;
  after: number;
  /** value is a number of workers/days etc. that is shown but never judged */
  infoOnly?: boolean;
}

export interface CohortRow {
  cohort: string;
  count: number;
  beforeMin: number;
  beforeMax: number;
  beforeSpread: number;
  afterMin: number;
  afterMax: number;
  afterSpread: number;
}

export interface TimetableMetrics {
  /** rule breaks that must never exist (double booking, day-off, health room, weekly days cap ...) */
  hardViolations: number;
  shortPlaces: number;
  /** people placed in a role that is not theirs (never allowed) */
  actingPlacements: number;
  /** newer staff (three- or four-part names) placed as Exam Supervisor */
  newStaffAsHead: number;
  /** rooms that lack a person of the right role, with how many of each kind are missing */
  unfilled: Array<{ date: string; period: number; room: string; slot: number; missingHeads: number; missingAssistants: number }>;
  consecutiveShifts: number;
  crossBuildingMoves: number;
  /** how many different people run between buildings (each counted once) */
  runningPeople: number;
  extraDailyShifts: number;
  extraDailyShifts2: number;
  overHours15: number;
  overHoursStaff: number;
  feedingOver: number;
  staffDays: number;
  cohortsAboveCap: number;
  capExcess: number;
  spreadSum: number;
  largestSpread: number;
  imbalance: number;
  cohorts: Array<{ cohort: string; count: number; min: number; max: number; spread: number; mean: number }>;
  /** the weighted score the solver minimises (lower is better) */
  score: number;
  /** short readable lists of the worst problems, for the report */
  examples: {
    hard: string[];
    consecutive: string[];
    crossBuilding: string[];
    short: string[];
  };
}

export type OptimizerVerdict = 'better' | 'equal' | 'worse' | 'infeasible' | 'unknown';

export interface UnstaffedRoom {
  date: string;
  period: number;
  room: string;
  missingHeads: number;
  missingAssistants: number;
}

export interface SlotShortage {
  date: string;
  period: number;
  needHeads: number;
  eligibleHeads: number;
  needAssistants: number;
  eligibleAssistants: number;
}

export interface OptimizerReport {
  verdict: OptimizerVerdict;
  /** rooms that cannot be staffed with people in their own role, even after optimizing */
  unstaffed: UnstaffedRoom[];
  /** per period: how many people the rooms need against how many eligible people exist */
  shortages: SlotShortage[];
  /** concrete ways to close the gaps (roles are never bent, so these change the inputs instead) */
  suggestions: string[];
  rows: CriterionRow[];
  cohorts: CohortRow[];
  baseline: { score: number; assignmentRows: number; reserveCount: number; source: 'saved' | 'fresh' };
  optimized: { score: number; assignmentRows: number; reserveCount: number };
  changedPlaces: number;
  totalPlaces: number;
  solver: { status: string; optimal: boolean; wallS?: number; workers?: number; gapPct?: number | null };
  solved: string[];
  remaining: string[];
  notes: string[];
}
