import type { Assignment } from '@/types/database.types';
import { getRoomBuilding } from '@/lib/algorithms/auto-assignment';
import {
  candidateCost,
  isNewStaff,
  isStaticallyAvailable,
  maxDaysPerWeek,
  roleKind,
  type OptContext,
} from './context';
import type { SolverModel, TimetableMetrics } from './types';
import { OPTIMIZER_WEIGHTS } from './weights';

interface Duty {
  building: string;
  start: number;
  end: number;
  rooms: Set<string>;
  head: boolean;
  committees: boolean;
}

const EXAMPLE_LIMIT = 6;

/**
 * Scores one timetable (a list of assignment rows) under the session's rules. The SAME function scores the
 * current timetable and the optimized one, so the comparison is like for like. It counts exactly what the solver
 * is asked to minimise (see weights.ts), plus the hard rules that must never be broken.
 */
export function evaluateTimetable(ctx: OptContext, model: SolverModel, rows: Assignment[]): TimetableMetrics {
  const constraints = ctx.config.constraints;
  const strictRoles = constraints.enforce_strict_roles !== false;
  const maxDaily = model.rules.maxDailyShifts;
  const policy = model.rules.consecutivePolicy;
  const W = OPTIMIZER_WEIGHTS;

  const duties = new Map<number, Map<number, Duty>>();
  const heads = new Map<string, Set<number>>();
  const assists = new Map<string, Set<number>>();
  const placements = new Set<string>();
  const nameOf = (si: number) => ctx.staff[si]?.name || ctx.staff[si]?.id || `#${si}`;
  const slotLabel = (slot: number) => `${ctx.slots[slot].date} P${ctx.slots[slot].period}`;

  for (const a of rows) {
    const si = ctx.staffIndex.get(a.staff_id);
    const slot = ctx.slotOfSession.get(a.exam_session_id);
    if (si === undefined || slot === undefined) continue; // invisible to the engine as well
    const g = ctx.groupOfSession.get(a.exam_session_id);
    const room = ctx.roomOfSession.get(a.exam_session_id) ?? null;
    const kind = roleKind(a.role);
    const building = g ? g.building : getRoomBuilding(room, room?.room_name);
    if (!duties.has(si)) duties.set(si, new Map());
    const perStaff = duties.get(si)!;
    if (!perStaff.has(slot)) perStaff.set(slot, { building, start: Infinity, end: -Infinity, rooms: new Set(), head: false, committees: false });
    const duty = perStaff.get(slot)!;
    const times = ctx.sessionTimes.get(a.exam_session_id) || { start: ctx.slots[slot].start, end: ctx.slots[slot].end };
    duty.start = Math.min(duty.start, times.start);
    duty.end = Math.max(duty.end, times.end);
    if (kind === 'committees') {
      duty.committees = true;
      if (g) placements.add(`${si}|${g.id}|cs`);
      continue;
    }
    duty.rooms.add(room?.id || a.exam_session_id);
    if (kind === 'head') duty.head = true;
    if (g && (kind === 'head' || kind === 'assist')) {
      placements.add(`${si}|${g.id}|${kind}`);
      // Only people in their own role fill a place. Someone in a role that is not theirs does not count as staff.
      if (candidateCost(kind, ctx.staff[si], strictRoles) === 0) {
        const m = kind === 'head' ? heads : assists;
        if (!m.has(g.id)) m.set(g.id, new Set());
        m.get(g.id)!.add(si);
      }
    }
  }

  // ── coverage: places without a person of the right role ──
  let shortPlaces = 0;
  const shortExamples: string[] = [];
  const unfilled: TimetableMetrics['unfilled'] = [];
  for (const g of ctx.groups) {
    const missH = Math.max(0, g.need.head - (heads.get(g.id)?.size || 0));
    const missA = Math.max(0, g.need.assist - (assists.get(g.id)?.size || 0));
    if (missH + missA > 0) {
      unfilled.push({ date: ctx.slots[g.slot].date, period: ctx.slots[g.slot].period, room: g.roomName || 'Room', slot: g.slot, missingHeads: missH, missingAssistants: missA });
      shortPlaces += missH + missA;
      if (shortExamples.length < EXAMPLE_LIMIT) shortExamples.push(`${g.roomName || 'Room'} · ${slotLabel(g.slot)} · missing ${missH + missA}`);
    }
  }

  // ── hard rules ──
  let hard = 0;
  const hardExamples: string[] = [];
  const noteHard = (text: string) => { hard++; if (hardExamples.length < EXAMPLE_LIMIT) hardExamples.push(text); };
  let acting = 0;
  let newAsHead = 0;
  for (const key of placements) {
    const [siS, gid, kind] = key.split('|');
    const si = Number(siS);
    const g = ctx.groups.find((x) => x.id === gid)!;
    const st = ctx.staff[si];
    if (kind === 'head' && isNewStaff(st)) newAsHead++;
    if (!isStaticallyAvailable(ctx, st, g)) noteHard(`${nameOf(si)} · ${g.roomName || 'Room'} · ${slotLabel(g.slot)} · not allowed (day off, role or room restriction)`);
    if (kind !== 'cs' && candidateCost(kind as 'head' | 'assist', st, strictRoles) === null) {
      acting++;
      noteHard(`${nameOf(si)} · ${g.roomName || 'Room'} · ${slotLabel(g.slot)} · placed as ${kind === 'head' ? 'Exam Supervisor' : 'Invigilator'} but their role is ${st.supervision_role} (never allowed)`);
    }
  }

  const slotsByDay = ctx.days.map((d) => d.slots);
  const concurrentOf = new Map<number, number[]>();
  for (const [a, b] of ctx.concurrent) {
    if (!concurrentOf.has(a)) concurrentOf.set(a, []);
    concurrentOf.get(a)!.push(b);
  }

  let consecutive = 0;
  let crossBuilding = 0;
  let runningPeople = 0;
  let extra = 0;
  let extra2 = 0;
  let over15 = 0;
  let overStaff = 0;
  let feedingOver = 0;
  let staffDays = 0;
  const consExamples: string[] = [];
  const xbExamples: string[] = [];
  const loads = new Map<number, number>();

  for (const [si, perSlot] of duties) {
    const st = ctx.staff[si];
    const ms = model.staff[si];

    // one room per period (committees supervisors may cover several rooms)
    for (const [slot, duty] of perSlot) {
      if (!duty.committees && duty.rooms.size > 1) noteHard(`${nameOf(si)} · ${slotLabel(slot)} · in ${duty.rooms.size} rooms at once`);
      for (const other of concurrentOf.get(slot) || []) {
        const od = perSlot.get(other);
        if (od && !duty.committees && !od.committees) noteHard(`${nameOf(si)} · ${slotLabel(slot)} overlaps ${slotLabel(other)}`);
      }
    }

    // days, daily shifts, weekly days cap
    const daysByWeek = new Map<string, number>();
    let minutes15 = 0;
    let usedDays = 0;
    for (let d = 0; d < slotsByDay.length; d++) {
      const todays = slotsByDay[d].filter((s) => perSlot.has(s));
      if (todays.length === 0) continue;
      usedDays++;
      staffDays++;
      const wk = ctx.days[d].week;
      daysByWeek.set(wk, (daysByWeek.get(wk) || 0) + 1);
      if (todays.length > maxDaily) extra += todays.length - maxDaily;
      if (todays.length > maxDaily + 1) extra2 += todays.length - (maxDaily + 1);
    }
    for (const [wk, n] of daysByWeek) {
      const cap = ms ? ms.maxDays : maxDaysPerWeek(st, ctx.config);
      if (n > cap) noteHard(`${nameOf(si)} · ${n} days in the week of ${wk} (limit ${cap})`);
    }
    for (const slot of perSlot.keys()) minutes15 += Math.ceil(ctx.slots[slot].dur / 15);
    if (ms && minutes15 > ms.limit15) { over15 += minutes15 - ms.limit15; overStaff++; }
    if (ms && ms.feedAllow >= 0 && usedDays > ms.feedAllow) feedingOver += usedDays - ms.feedAllow;
    loads.set(si, perSlot.size);

    // adjacent periods and back-to-back shifts in different buildings
    for (const [a, b] of ctx.adjacent) {
      if (perSlot.has(a) && perSlot.has(b)) {
        if (policy === 'strictly_prevent') noteHard(`${nameOf(si)} · ${slotLabel(a)} and ${slotLabel(b)} are back to back (not allowed)`);
        else if (policy === 'avoid') {
          consecutive++;
          if (consExamples.length < EXAMPLE_LIMIT) consExamples.push(`${nameOf(si)} · ${slotLabel(a)} → P${ctx.slots[b].period}`);
        }
      }
    }
    let ranHere = false;
    for (const [a, b] of ctx.tight) {
      const da = perSlot.get(a);
      const db = perSlot.get(b);
      if (!da || !db) continue;
      // the gap is measured between the actual exams, not between the whole periods
      const gap = db.start - da.end;
      if (gap < 0 || gap > 15) continue;
      // A Committees Supervisor walking between buildings is not running: no envelopes, they only visit the rooms
      if (!da.committees && !db.committees && da.building !== 'UNKNOWN' && db.building !== 'UNKNOWN' && da.building !== db.building) {
        crossBuilding++;
        ranHere = true;
        if (xbExamples.length < EXAMPLE_LIMIT) xbExamples.push(`${nameOf(si)} · ${slotLabel(a)} ${da.building} → P${ctx.slots[b].period} ${db.building}`);
      }
      // an Exam Supervisor who just left another room cannot open the next one as Exam Supervisor
      if (da.head && db.head && da.rooms.size && db.rooms.size) {
        const same = [...da.rooms].every((r) => db.rooms.has(r));
        if (!same) noteHard(`${nameOf(si)} · Exam Supervisor in ${slotLabel(a)} and again in P${ctx.slots[b].period} in another room`);
      }
    }
    if (ranHere) runningPeople++;
  }

  // ── fairness inside each peer group ──
  const cohorts: TimetableMetrics['cohorts'] = [];
  let spreadSum = 0;
  let capExcess = 0;
  let above = 0;
  let largest = 0;
  let imbalance = 0;
  const cap = model.rules.spreadCap;
  for (const c of model.cohorts) {
    const values = c.members.map((si) => loads.get(si) || 0);
    if (values.length === 0) continue;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const mean = values.reduce((x, y) => x + y, 0) / values.length;
    const spread = max - min;
    spreadSum += spread;
    largest = Math.max(largest, spread);
    if (spread > cap) { above++; capExcess += spread - cap; }
    imbalance += Math.sqrt(values.reduce((x, y) => x + (y - mean) ** 2, 0) / values.length);
    cohorts.push({ cohort: c.name, count: values.length, min, max, spread, mean: Number(mean.toFixed(2)) });
  }

  const score =
    W.violation * (hard - acting) +
    W.short * shortPlaces +
    W.roleViolation * acting +
    W.newAsHead * newAsHead +
    W.crossBuilding * crossBuilding +
    W.capExcess * capExcess +
    W.spread * spreadSum +
    W.consecutive * consecutive +
    W.daily * extra +
    W.daily2 * extra2 +
    W.hours * over15 +
    W.feeding * feedingOver +
    W.days * staffDays;

  return {
    hardViolations: hard,
    shortPlaces,
    actingPlacements: acting,
    newStaffAsHead: newAsHead,
    unfilled,
    consecutiveShifts: consecutive,
    crossBuildingMoves: crossBuilding,
    runningPeople,
    extraDailyShifts: extra,
    extraDailyShifts2: extra2,
    overHours15: over15,
    overHoursStaff: overStaff,
    feedingOver,
    staffDays,
    cohortsAboveCap: above,
    capExcess,
    spreadSum,
    largestSpread: largest,
    imbalance: Number(imbalance.toFixed(2)),
    cohorts,
    score,
    examples: { hard: hardExamples, consecutive: consExamples, crossBuilding: xbExamples, short: shortExamples },
  };
}
