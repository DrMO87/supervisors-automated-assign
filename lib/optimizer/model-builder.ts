import type { Assignment, Staff } from '@/types/database.types';
import { getFeedingMotherEarlyLeaveDays, getRoomBuilding } from '@/lib/algorithms/auto-assignment';
import {
  candidateCost,
  cohortOf,
  roleKind,
  isNewStaff,
  isStaticallyAvailable,
  maxDaysPerWeek,
  weeklyMinutesLimit,
  type OptContext,
} from './context';
import type { PositionRole, SolverFixed, SolverModel, SolverPosition } from './types';
import { OPTIMIZER_WEIGHTS } from './weights';

export interface BuildInput {
  ctx: OptContext;
  /** the current timetable for the sessions being optimised (all roles) */
  baseline: Assignment[];
  /** duties outside the optimised scope that stay as they are (the engine's "remaining existing assignments") */
  fixedOthers: Assignment[];
  /** manual overrides inside the scope: these people stay in their places */
  manual: Assignment[];
  timeLimitSec: number;
}

export interface PositionMeta {
  /** every room group the place covers (one for an Exam Supervisor / Invigilator place, several for a committees block) */
  groupIds: string[];
  role: PositionRole;
}

export interface BuiltModel {
  model: SolverModel;
  meta: PositionMeta[];
  stats: { positions: number; places: number; candidatePairs: number; pruned: boolean };
}

/** Stops a very large week from producing a model too big to solve in the time limit */
const MAX_CANDIDATE_PAIRS = 320_000;

export function buildSolverModel(input: BuildInput): BuiltModel {
  const { ctx, baseline, fixedOthers, manual } = input;
  const constraints = ctx.config.constraints;
  const strictRoles = constraints.enforce_strict_roles !== false;

  // ── fixed duties the solver cannot move: Committees Supervisors and anything outside the scope ──
  const fixed: SolverFixed[] = [];
  const fixedSeen = new Set<string>();
  const fixedStaff = new Set<number>();
  const addFixed = (a: Assignment, kind: PositionRole | 'committees' | null) => {
    const s = ctx.staffIndex.get(a.staff_id);
    const slot = ctx.slotOfSession.get(a.exam_session_id);
    if (s === undefined || slot === undefined) return; // locked / unknown sessions are invisible to the engine too
    const g = ctx.groupOfSession.get(a.exam_session_id);
    const room = ctx.roomOfSession.get(a.exam_session_id) ?? null;
    const building = g ? g.building : getRoomBuilding(room, room?.room_name);
    const head = kind === 'head';
    const times = ctx.sessionTimes.get(a.exam_session_id) || { start: ctx.slots[slot].start, end: ctx.slots[slot].end };
    const key = `${s}|${slot}|${building}|${head ? 1 : 0}|${times.start}|${times.end}`;
    if (fixedSeen.has(key)) return;
    fixedSeen.add(key);
    fixed.push({ s, slot, building, start: times.start, end: times.end, head, committees: kind === 'committees' });
    fixedStaff.add(s);
  };
  for (const a of fixedOthers) addFixed(a, roleKind(a.role));

  // ── places to fill: one per (room group, role) with `need` people ──
  const positions: SolverPosition[] = [];
  const meta: PositionMeta[] = [];
  const posIndex = new Map<string, number>();
  const hasCand = new Set<number>();
  const availCache = new Map<string, boolean>();
  const isAvail = (si: number, st: Staff, gi: number) => {
    const g = ctx.groups[gi];
    const key = `${si}|${g.sample.exam_date}|${g.sample.room_id}|${g.isOral ? 1 : 0}`;
    let v = availCache.get(key);
    if (v === undefined) {
      v = isStaticallyAvailable(ctx, st, g);
      availCache.set(key, v);
    }
    return v;
  };

  ctx.groups.forEach((g, gi) => {
    (['head', 'assist'] as PositionRole[]).forEach((role) => {
      const need = role === 'head' ? g.need.head : g.need.assist;
      if (need <= 0) return;
      const cands: Array<[number, number]> = [];
      ctx.staff.forEach((st, si) => {
        const cost = candidateCost(role, st, strictRoles);
        if (cost === null) return;
        if (!isAvail(si, st, gi)) return;
        cands.push([si, cost]);
      });
      posIndex.set(`${g.id}|${role}`, positions.length);
      meta.push({ groupIds: [g.id], role });
      positions.push({ groupId: g.id, role, need, slot: g.slot, building: g.building, room: g.roomName, start: g.start, end: g.end, cands });
    });
  });

  // ── committees blocks: the blocks of rooms the standard engine formed (one Committees Supervisor per block) ──
  // The blocks themselves stay as they are (they already respect the rooms-per-lecturer and floors limits);
  // only WHICH Committees Supervisor covers each block is decided here.
  const groupIdx = new Map(ctx.groups.map((g, i) => [g.id, i]));
  const blocks = new Map<string, Set<string>>();
  for (const a of baseline) {
    if (roleKind(a.role) !== 'committees') continue;
    const g = ctx.groupOfSession.get(a.exam_session_id);
    const slot = ctx.slotOfSession.get(a.exam_session_id);
    if (!g || slot === undefined) continue;
    const key = `${a.staff_id}|${slot}`;
    if (!blocks.has(key)) blocks.set(key, new Set());
    blocks.get(key)!.add(g.id);
  }
  const csPosOfGroup = new Map<string, number>();
  for (const groupSet of blocks.values()) {
    const gids = [...groupSet];
    const first = ctx.groups[groupIdx.get(gids[0])!];
    const cands: Array<[number, number]> = [];
    ctx.staff.forEach((st, si) => {
      if (candidateCost('cs', st, strictRoles) === null) return;
      if (!gids.every((gid) => isAvail(si, st, groupIdx.get(gid)!))) return;
      cands.push([si, 0]);
    });
    const p = positions.length;
    for (const gid of gids) csPosOfGroup.set(gid, p);
    posIndex.set(`cs${p}`, p);
    meta.push({ groupIds: gids, role: 'cs' });
    const blockGroups = gids.map((gid) => ctx.groups[groupIdx.get(gid)!]);
    positions.push({
      groupId: first.id, role: 'cs', need: 1, slot: first.slot, building: first.building, room: first.roomName,
      start: Math.min(...blockGroups.map((x) => x.start)), end: Math.max(...blockGroups.map((x) => x.end)), cands,
    });
  }

  // ── hint (the current timetable) and forced places (manual overrides) ──
  const hint: Array<[number, number]> = [];
  const forced: Array<[number, number]> = [];
  const hintSeen = new Set<string>();
  const place = (a: Assignment, list: Array<[number, number]>, seen: Set<string>, mustExist: boolean) => {
    const kind = roleKind(a.role);
    if (kind === null) return;
    const g = ctx.groupOfSession.get(a.exam_session_id);
    const si = ctx.staffIndex.get(a.staff_id);
    if (!g || si === undefined) return;
    const p = kind === 'committees' ? csPosOfGroup.get(g.id) : posIndex.get(`${g.id}|${kind}`);
    if (p === undefined) return;
    const key = `${p}|${si}`;
    if (seen.has(key)) return;
    const pos = positions[p];
    if (!pos.cands.some(([c]) => c === si)) {
      const st = ctx.staff[si];
      // The current timetable may use someone the rules do not allow here (a health restriction added later, or a
      // person in a role that is not theirs). Keep that choice available at a heavy cost so the current timetable
      // is a complete starting point, and so the solver moves the person whenever it can.
      const roleOk = candidateCost(pos.role, st, strictRoles) === 0;
      const allowed = mustExist || meta[p].groupIds.every((gid) => isAvail(si, st, groupIdx.get(gid)!));
      pos.cands.push([si, !roleOk ? 3 : allowed ? 0 : 2]);
    }
    seen.add(key);
    list.push([p, si]);
  };
  const forcedSeen = new Set<string>();
  for (const a of manual) place(a, forced, forcedSeen, true);
  for (const a of baseline) place(a, hint, hintSeen, false);

  // ── keep the model small enough on very large weeks ──
  let pairs = positions.reduce((n, p) => n + p.cands.length, 0);
  let pruned = false;
  if (pairs > MAX_CANDIDATE_PAIRS) {
    pruned = true;
    const keep = new Set<string>([...hint, ...forced].map(([p, s]) => `${p}|${s}`));
    const load = new Map<number, number>();
    for (const [, s] of hint) load.set(s, (load.get(s) || 0) + 1);
    const perPos = Math.max(12, Math.floor(MAX_CANDIDATE_PAIRS / positions.length));
    for (let p = 0; p < positions.length; p++) {
      const pos = positions[p];
      if (pos.cands.length <= perPos) continue;
      const must = pos.cands.filter(([s]) => keep.has(`${p}|${s}`));
      const rest = pos.cands
        .filter(([s]) => !keep.has(`${p}|${s}`))
        .sort((a, b) => a[1] - b[1] || (load.get(a[0]) || 0) - (load.get(b[0]) || 0));
      pos.cands = [...must, ...rest.slice(0, Math.max(0, perPos - must.length))];
    }
    pairs = positions.reduce((n, p) => n + p.cands.length, 0);
  }
  for (const pos of positions) for (const [s] of pos.cands) hasCand.add(s);

  // ── staff and fairness groups ──
  const staff = ctx.staff.map((st) => {
    const fm = st.is_feeding_mother && st.feeding_mother_days > 0 ? getFeedingMotherEarlyLeaveDays(st) : null;
    return {
      id: st.id,
      cohort: cohortOf(st),
      maxDays: maxDaysPerWeek(st, ctx.config),
      limit15: Math.floor(weeklyMinutesLimit(st, ctx.config) / 15),
      feedAllow: fm ? Math.max(fm.maxDays2h, fm.maxDays1h) : -1,
    };
  });
  const cohortMap = new Map<string, number[]>();
  ctx.staff.forEach((st, si) => {
    const active = st.availability_status === 'Available' && (st.working_days?.length || 0) > 0;
    if (!active) return;
    if (!hasCand.has(si) && !fixedStaff.has(si)) return; // cannot work this week, so cannot be balanced
    const name = cohortOf(st);
    if (!cohortMap.has(name)) cohortMap.set(name, []);
    cohortMap.get(name)!.push(si);
  });

  const policy = constraints.consecutive_shifts_policy || (!constraints.allow_consecutive_shifts ? 'avoid' : 'allow');

  const model: SolverModel = {
    timeLimit: Math.max(5, Math.round(input.timeLimitSec)),
    rules: {
      maxDailyShifts: constraints.max_daily_shifts ?? 2,
      consecutivePolicy: policy as 'allow' | 'avoid' | 'strictly_prevent',
      spreadCap: constraints.max_score_delta_from_average ?? 3,
    },
    weights: OPTIMIZER_WEIGHTS,
    days: ctx.days.map((d) => ({ date: d.date, week: d.week, slots: d.slots })),
    slots: ctx.slots.map((s) => ({ date: s.date, period: s.period, day: s.day, start: s.start, end: s.end, dur15: Math.ceil(s.dur / 15) })),
    concurrent: ctx.concurrent,
    tight: ctx.tight,
    adjacent: ctx.adjacent,
    staff,
    cohorts: [...cohortMap.entries()].map(([name, members]) => ({ name, members })),
    positions,
    fixed,
    forced,
    hint,
    // The optimized timetable may never leave more places empty than the current one does
    newStaff: ctx.staff.map((st, i) => (isNewStaff(st) ? i : -1)).filter((i) => i >= 0),
    maxShort: hint.length === 0
      ? undefined
      : positions.reduce((n, pos, p) => n + Math.max(0, pos.need - hint.filter(([hp]) => hp === p).length), 0),
  };

  return {
    model,
    meta,
    stats: {
      positions: positions.length,
      places: positions.reduce((n, p) => n + p.need, 0),
      candidatePairs: pairs,
      pruned,
    },
  };
}

/** Everyone who counts in the fairness comparison: available, with working days, and able to work this week */
export function fairnessMembers(model: SolverModel): Map<string, Set<number>> {
  return new Map(model.cohorts.map((c) => [c.name, new Set(c.members)]));
}

/**
 * A model with everything the evaluator needs (staff limits, peer groups, rules) but no places to fill and no
 * candidate lists, so it is cheap. Used for the live counters on the schedule screen.
 */
export function buildEvalModel(ctx: OptContext): SolverModel {
  const constraints = ctx.config.constraints;
  const staff = ctx.staff.map((st) => {
    const fm = st.is_feeding_mother && st.feeding_mother_days > 0 ? getFeedingMotherEarlyLeaveDays(st) : null;
    return {
      id: st.id,
      cohort: cohortOf(st),
      maxDays: maxDaysPerWeek(st, ctx.config),
      limit15: Math.floor(weeklyMinutesLimit(st, ctx.config) / 15),
      feedAllow: fm ? Math.max(fm.maxDays2h, fm.maxDays1h) : -1,
    };
  });
  const cohortMap = new Map<string, number[]>();
  ctx.staff.forEach((st, si) => {
    if (st.availability_status !== 'Available' || (st.working_days?.length || 0) === 0) return;
    const name = cohortOf(st);
    if (!cohortMap.has(name)) cohortMap.set(name, []);
    cohortMap.get(name)!.push(si);
  });
  const policy = constraints.consecutive_shifts_policy || (!constraints.allow_consecutive_shifts ? 'avoid' : 'allow');
  return {
    timeLimit: 0,
    rules: {
      maxDailyShifts: constraints.max_daily_shifts ?? 2,
      consecutivePolicy: policy as 'allow' | 'avoid' | 'strictly_prevent',
      spreadCap: constraints.max_score_delta_from_average ?? 3,
    },
    weights: OPTIMIZER_WEIGHTS,
    days: ctx.days.map((d) => ({ date: d.date, week: d.week, slots: d.slots })),
    slots: [],
    concurrent: ctx.concurrent,
    tight: ctx.tight,
    adjacent: ctx.adjacent,
    staff,
    cohorts: [...cohortMap.entries()].map(([name, members]) => ({ name, members })),
    positions: [],
    fixed: [],
    forced: [],
    hint: [],
    newStaff: [],
  };
}