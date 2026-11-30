import type { ExamSession, PeriodFreeStaff, Room, Staff } from '@/types/database.types';
import type { AutoAssignConfig } from '@/lib/algorithms/auto-assignment';
import {
  candidateCost,
  isStaticallyAvailable,
  maxDaysPerWeek,
  prepareContext,
  roleKind,
  type GroupInfo,
  type OptContext,
} from './context';

// A small report for every period of the schedule screen: how many people each place needs, how many of each kind
// of person exist, and, when something is short, WHY. Two levels of "available" are shown:
//   - that day: not off, on the day itself
//   - after the rules: also not already used, not at a limit, not blocked by a rule

export type RoleGroup = 'es' | 'inv' | 'both' | 'cs';

export interface PeopleCount { es: number; inv: number; both: number; cs: number }

export interface PeriodReport {
  date: string;
  period: number;
  rooms: number;
  /** places to fill */
  need: { head: number; assist: number; cs: number };
  /** places that have nobody of the right role */
  short: { head: number; assist: number; cs: number };
  /** people placed in this period, by kind of person */
  placed: PeopleCount;
  /** of the "both" people placed: how many as Exam Supervisor and how many as Invigilator */
  bothAs: { head: number; assist: number };
  /** people who are not off that day */
  poolDay: PeopleCount;
  /** people who can still be used in this period after the rules */
  usable: PeopleCount;
  /** of the "both" people still usable: how many only as Invigilator (they just supervised another room) */
  bothOnlyAsInvigilator: number;
  reserves: number;
  /** why people are not usable, for Exam Supervisor places and for Invigilator places */
  headWhy: Array<{ label: string; count: number }>;
  assistWhy: Array<{ label: string; count: number }>;
  csWhy: Array<{ label: string; count: number }>;
}

export interface PlainAssignment { exam_session_id: string; staff_id: string; role: string }

export const roleGroupOf = (st: Staff): RoleGroup | null => {
  switch (st.supervision_role) {
    case 'Exam Supervisor': return 'es';
    case 'Invigilator': return 'inv';
    case 'Invigilator / Exam Supervisor': return 'both';
    case 'Committees Supervisor': return 'cs';
    default: return null;
  }
};

const emptyCount = (): PeopleCount => ({ es: 0, inv: 0, both: 0, cs: 0 });

/** The engine's day-level rules: leave, standard off-days (unless a universal working day), weekly pattern */
function isOffThatDay(st: Staff, date: string, calendarRules: Array<{ is_universal_working_day?: boolean; start_date: string; end_date: string }>): boolean {
  if (st.specific_off_dates?.includes(date)) return true;
  if (st.specific_standard_off_dates?.includes(date)) {
    const uwd = calendarRules.some((r) => r.is_universal_working_day && r.start_date <= date && r.end_date >= date);
    if (!uwd) return true;
  }
  if (st.working_days && st.working_days.length > 0) {
    const dayName = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    if (!st.working_days.includes(dayName)) return true;
  }
  return false;
}

/** How many Committees Supervisors the rooms of a period need: the blocks the engine forms (rooms and floors limits) */
function committeeBlocksNeeded(groups: GroupInfo[], rooms: Room[], config: AutoAssignConfig): number {
  if (config.constraints.require_committees_supervisors === false) return 0;
  const maxRooms = config.constraints.max_rooms_per_lecturer || 3;
  const maxFloors = config.constraints.max_floors_per_supervisor || 2;
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const byBuilding = new Map<string, GroupInfo[]>();
  for (const g of groups) {
    if (g.isOral) continue; // Committees Supervisors do not supervise oral exams
    const room = roomById.get(g.group.room_id);
    const building = room?.building_code || room?.building || 'UNKNOWN';
    if (!byBuilding.has(building)) byBuilding.set(building, []);
    byBuilding.get(building)!.push(g);
  }
  let blocks = 0;
  for (const list of byBuilding.values()) {
    const sorted = [...list].sort((a, b) => (roomById.get(a.group.room_id)?.floor || 0) - (roomById.get(b.group.room_id)?.floor || 0));
    let inChunk = 0;
    let floors = new Set<number>();
    for (const g of sorted) {
      const floor = roomById.get(g.group.room_id)?.floor || 0;
      if (inChunk >= maxRooms || (!floors.has(floor) && floors.size >= maxFloors)) {
        blocks++;
        inChunk = 0;
        floors = new Set();
      }
      inChunk++;
      floors.add(floor);
    }
    if (inChunk > 0) blocks++;
  }
  return blocks;
}

export function buildPeriodReports(args: {
  sessions: ExamSession[];
  staff: Staff[];
  rooms: Room[];
  config: AutoAssignConfig;
  rows: PlainAssignment[];
  reserves: Array<Pick<PeriodFreeStaff, 'staff_id' | 'exam_date' | 'period'>>;
}): Map<string, PeriodReport> {
  const ctx: OptContext = prepareContext({ sessions: args.sessions, staff: args.staff, rooms: args.rooms, config: args.config, scope: {} });
  const out = new Map<string, PeriodReport>();
  if (ctx.slots.length === 0) return out;
  const calendarRules = (args.config.calendarRules || []) as Array<{ is_universal_working_day?: boolean; start_date: string; end_date: string }>;
  const constraints = args.config.constraints;
  const maxDaily = constraints.max_daily_shifts ?? 2;

  // what each person does: per slot, with the kind of duty and the rooms
  type Duty = { head: boolean; assist: boolean; committees: boolean; rooms: Set<string> };
  const duties = new Map<number, Map<number, Duty>>();
  const heads = new Map<string, Set<number>>();
  const assists = new Map<string, Set<number>>();
  for (const a of args.rows) {
    const si = ctx.staffIndex.get(a.staff_id);
    const slot = ctx.slotOfSession.get(a.exam_session_id);
    if (si === undefined || slot === undefined) continue;
    const kind = roleKind(a.role);
    if (kind === null) continue;
    if (!duties.has(si)) duties.set(si, new Map());
    const per = duties.get(si)!;
    if (!per.has(slot)) per.set(slot, { head: false, assist: false, committees: false, rooms: new Set() });
    const d = per.get(slot)!;
    const g = ctx.groupOfSession.get(a.exam_session_id);
    if (kind === 'committees') { d.committees = true; continue; }
    d.rooms.add(g?.id || a.exam_session_id);
    if (kind === 'head') d.head = true; else d.assist = true;
    if (g) {
      const legit = candidateCost(kind, ctx.staff[si]) === 0;
      if (legit) {
        const m = kind === 'head' ? heads : assists;
        if (!m.has(g.id)) m.set(g.id, new Set());
        m.get(g.id)!.add(si);
      }
    }
  }

  const concurrentOf = new Map<number, number[]>();
  for (const [a, b] of ctx.concurrent) {
    if (!concurrentOf.has(a)) concurrentOf.set(a, []);
    if (!concurrentOf.has(b)) concurrentOf.set(b, []);
    concurrentOf.get(a)!.push(b);
    concurrentOf.get(b)!.push(a);
  }
  const tightBefore = new Map<number, number[]>();
  for (const [a, b] of ctx.tight) {
    if (!tightBefore.has(b)) tightBefore.set(b, []);
    tightBefore.get(b)!.push(a);
  }
  const reserveSlots = new Map<string, Set<number>>(); // staff id -> slots they are a reserve in
  for (const r of args.reserves) {
    const slot = ctx.slots.find((s) => s.date === r.exam_date?.slice(0, 10) && s.period === r.period);
    if (!slot) continue;
    if (!reserveSlots.has(r.staff_id)) reserveSlots.set(r.staff_id, new Set());
    reserveSlots.get(r.staff_id)!.add(slot.index);
  }

  for (const slot of ctx.slots) {
    const groups = ctx.groups.filter((g) => g.slot === slot.index);
    if (groups.length === 0) continue;
    const week = ctx.days[slot.day].week;
    const need = { head: 0, assist: 0, cs: committeeBlocksNeeded(groups, args.rooms, args.config) };
    const short = { head: 0, assist: 0, cs: 0 };
    for (const g of groups) {
      need.head += g.need.head;
      need.assist += g.need.assist;
      short.head += Math.max(0, g.need.head - (heads.get(g.id)?.size || 0));
      short.assist += Math.max(0, g.need.assist - (assists.get(g.id)?.size || 0));
    }

    const placed = emptyCount();
    const bothAs = { head: 0, assist: 0 };
    const poolDay = emptyCount();
    const usable = emptyCount();
    let bothOnlyInv = 0;
    const why = { head: new Map<string, number>(), assist: new Map<string, number>(), cs: new Map<string, number>() };
    const bump = (m: Map<string, number>, label: string) => m.set(label, (m.get(label) || 0) + 1);

    ctx.staff.forEach((st, si) => {
      const grp = roleGroupOf(st);
      if (!grp) return;
      const mine = duties.get(si)?.get(slot.index);
      if (mine) {
        placed[grp]++;
        if (grp === 'both') { if (mine.head) bothAs.head++; else bothAs.assist++; }
      }
      if (isOffThatDay(st, slot.date, calendarRules)) return; // not in the pool of that day at all
      poolDay[grp]++;
      if (mine) return; // already used in this period

      // ── why this person cannot be used now ──
      const target = grp === 'cs' ? why.cs : (grp === 'es' ? why.head : grp === 'inv' ? why.assist : null);
      const block = (label: string) => {
        if (target) bump(target, label);
        else { bump(why.head, label); bump(why.assist, label); }
      };
      if (reserveSlots.get(st.id)?.has(slot.index)) return block('already a reserve in this period');
      for (const other of concurrentOf.get(slot.index) || []) {
        if (duties.get(si)?.has(other)) return block('on duty in an overlapping period');
      }
      const per = duties.get(si);
      const datesThisWeek = new Set<string>();
      let shiftsToday = 0;
      if (per) {
        for (const t of per.keys()) {
          const sl = ctx.slots[t];
          if (ctx.days[sl.day].week === week) datesThisWeek.add(sl.date);
          if (sl.date === slot.date) shiftsToday++;
        }
      }
      if (grp !== 'cs' && !datesThisWeek.has(slot.date) && datesThisWeek.size >= maxDaysPerWeek(st, args.config)) return block('already at the weekly days limit');
      if (shiftsToday >= maxDaily + 1) return block('already at the daily shifts limit');
      // static rules (health rooms, oral) for at least one room of this period
      const allowedSomewhere = st.has_health_issue
        ? groups.some((g) => isStaticallyAvailable(ctx, st, g))
        : isStaticallyAvailable(ctx, st, groups[0]);
      if (!allowedSomewhere) return block('room restrictions (health or oral)');

      // an Exam Supervisor who just left another room cannot open the next one as Exam Supervisor
      let justSupervised = false;
      if (grp === 'es' || grp === 'both') {
        for (const a of tightBefore.get(slot.index) || []) {
          if (per?.get(a)?.head) { justSupervised = true; break; }
        }
      }
      if (grp === 'es' && justSupervised) return block('just supervised a room in the previous period (cannot open another)');
      usable[grp]++;
      if (grp === 'both' && justSupervised) bothOnlyInv++;
    });

    // Committees Supervisors needed against those placed: placed people are the blocks covered
    short.cs = Math.max(0, need.cs - placed.cs);

    const rows = (m: Map<string, number>) => [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
    const reserves = args.reserves.filter((r) => r.exam_date?.slice(0, 10) === slot.date && r.period === slot.period).length;
    out.set(`${slot.date}-${slot.period}`, {
      date: slot.date, period: slot.period, rooms: groups.length,
      need, short, placed, bothAs, poolDay, usable, bothOnlyAsInvigilator: bothOnlyInv, reserves,
      headWhy: rows(why.head), assistWhy: rows(why.assist), csWhy: rows(why.cs),
    });
  }
  return out;
}
