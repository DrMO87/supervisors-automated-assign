import type { ExamSession, Room, Staff, RoomSessionGroup } from '@/types/database.types';
import { getSessionPeriod, normalizeTimeString, getDurationInMinutes } from '@/types/database.types';
import {
  applyUniversalWorkingDayOffDates,
  calculateRequiredStaff,
  getAcademicWeekKey,
  getRoomBuilding,
  isStaffAvailable,
  resolveBatchScope,
  type AutoAssignConfig,
} from '@/lib/algorithms/auto-assignment';
import type { PositionRole } from './types';
import { fairnessGroupOf } from '@/lib/utils/staff-standing';

// The shared picture of one run: the slots (date + period), the room groups to staff and the staff list as the
// standard engine sees it. Both the model builder and the evaluator read from it, so they can never disagree.

export interface SlotInfo {
  index: number;
  key: string;
  date: string;
  period: number;
  day: number;
  start: number;
  end: number;
  dur: number;
}

export interface DayInfo {
  date: string;
  week: string;
  slots: number[];
}

export interface GroupInfo {
  id: string;
  group: RoomSessionGroup;
  sessionIds: string[];
  sample: ExamSession;
  slot: number;
  room: Room | null;
  roomName: string;
  building: string;
  isOral: boolean;
  students: number;
  /** real start / end (minutes) of the exams in this room, used for exact back-to-back gaps */
  start: number;
  end: number;
  need: { head: number; assist: number };
}

export interface OptContext {
  sessions: ExamSession[];
  staff: Staff[];
  rooms: Room[];
  config: AutoAssignConfig;
  allDates: string[];
  slots: SlotInfo[];
  days: DayInfo[];
  slotOfSession: Map<string, number>;
  sessionTimes: Map<string, { start: number; end: number }>;
  roomOfSession: Map<string, Room | null>;
  groups: GroupInfo[];
  groupOfSession: Map<string, GroupInfo>;
  inScopeSessionIds: Set<string>;
  staffIndex: Map<string, number>;
  concurrent: Array<[number, number]>;
  tight: Array<[number, number]>;
  adjacent: Array<[number, number]>;
}

export interface PrepareInput {
  sessions: ExamSession[];
  staff: Staff[];
  rooms: Room[];
  config: AutoAssignConfig;
  scope: { onlyOral?: boolean; onlyFinal?: boolean; onlyMidterm?: boolean };
}

const toMin = (t?: string | null): number => {
  if (!t) return 0;
  const [h, m] = normalizeTimeString(t).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function prepareContext(input: PrepareInput): OptContext {
  const { sessions, rooms, config, scope } = input;

  // Same copy the standard engine works on, then the same universal-working-day off-days it applies
  const staff: Staff[] = input.staff.map((s) => ({
    ...s,
    specific_standard_off_dates: [...(s.specific_standard_off_dates || [])],
    specific_off_dates: [...(s.specific_off_dates || [])],
  }));
  const { effectiveSessions, roomGroups } = resolveBatchScope(sessions, config, scope.onlyOral, scope.onlyFinal, scope.onlyMidterm);
  const allDates = Array.from(new Set(effectiveSessions.map((s) => s.exam_date)));
  applyUniversalWorkingDayOffDates(staff, effectiveSessions, allDates, config);

  // ── slots: one per (date, period), built from every unlocked session of the week ──
  const slotMap = new Map<string, SlotInfo>();
  const slotOfSession = new Map<string, number>();
  const tmpKeyOfSession = new Map<string, string>();
  for (const s of sessions) {
    const date = s.exam_date.slice(0, 10);
    const period = getSessionPeriod(s, sessions);
    const key = `${date}_${period}`;
    const start = toMin(s.start_time);
    const end = s.end_time ? toMin(s.end_time) : start + 120;
    const dur = getDurationInMinutes(s.start_time, s.end_time);
    const cur = slotMap.get(key);
    if (!cur) {
      slotMap.set(key, { index: -1, key, date, period, day: -1, start, end, dur });
    } else {
      cur.start = Math.min(cur.start, start);
      cur.end = Math.max(cur.end, end);
      cur.dur = Math.max(cur.dur, dur);
    }
    tmpKeyOfSession.set(s.id, key);
  }
  const slots = [...slotMap.values()].sort((a, b) => (a.date === b.date ? a.period - b.period : a.date.localeCompare(b.date)));
  slots.forEach((sl, i) => { sl.index = i; });
  const dayDates = Array.from(new Set(slots.map((s) => s.date))).sort();
  const days: DayInfo[] = dayDates.map((date) => ({ date, week: getAcademicWeekKey(date), slots: [] }));
  const dayIdx = new Map(dayDates.map((d, i) => [d, i]));
  for (const sl of slots) {
    sl.day = dayIdx.get(sl.date)!;
    days[sl.day].slots.push(sl.index);
  }
  for (const [sid, key] of tmpKeyOfSession) slotOfSession.set(sid, slotMap.get(key)!.index);

  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const roomOfSession = new Map<string, Room | null>();
  for (const s of sessions) roomOfSession.set(s.id, roomById.get(s.room_id) ?? null);

  // ── slot relations ──
  const concurrent: Array<[number, number]> = [];
  const tight: Array<[number, number]> = [];
  const adjacent: Array<[number, number]> = [];
  for (const d of days) {
    for (let i = 0; i < d.slots.length; i++) {
      for (let j = i + 1; j < d.slots.length; j++) {
        const a = slots[d.slots[i]];
        const b = slots[d.slots[j]];
        const overlap = a.start === b.start || (a.start < b.end && b.start < a.end);
        if (overlap) {
          concurrent.push([a.index, b.index]);
          continue;
        }
        if (b.period - a.period === 1) adjacent.push([a.index, b.index]);
        const gap = b.start - a.end;
        if (gap >= 0 && gap <= 15) tight.push([a.index, b.index]);
      }
    }
  }

  // ── room groups with their staffing requirement (same formula as the engine) ──
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const sessionTimes = new Map<string, { start: number; end: number }>();
  for (const s of sessions) {
    const start = toMin(s.start_time);
    sessionTimes.set(s.id, { start, end: s.end_time ? toMin(s.end_time) : start + 120 });
  }
  const groups: GroupInfo[] = [];
  const groupOfSession = new Map<string, GroupInfo>();
  roomGroups.forEach((g, i) => {
    const sample = sessionById.get(g.session_ids[0]);
    if (!sample) return;
    const room = roomOfSession.get(sample.id) ?? null;
    const isOral = !!sample.exam_type?.toLowerCase().includes('oral');
    const req = calculateRequiredStaff(g.total_students, config.ratios, isOral, g.exam_date, config.calendarRules);
    const info: GroupInfo = {
      id: `g${i}`,
      group: g,
      sessionIds: g.session_ids,
      sample,
      slot: slotOfSession.get(sample.id)!,
      room,
      roomName: room?.room_name || (sample as any).room_name || (sample as any).room?.room_name || '',
      building: getRoomBuilding(room, room?.room_name || (sample as any).room_name),
      isOral,
      students: g.total_students,
      start: Math.min(...g.session_ids.map((id) => sessionTimes.get(id)!.start)),
      end: Math.max(...g.session_ids.map((id) => sessionTimes.get(id)!.end)),
      need: { head: req.headSupervisors, assist: req.assistants },
    };
    groups.push(info);
    for (const sid of g.session_ids) groupOfSession.set(sid, info);
  });

  return {
    sessions,
    staff,
    rooms,
    config,
    allDates,
    slots,
    days,
    slotOfSession,
    sessionTimes,
    roomOfSession,
    groups,
    groupOfSession,
    inScopeSessionIds: new Set(groups.flatMap((g) => g.sessionIds)),
    staffIndex: new Map(staff.map((s, i) => [s.id, i])),
    concurrent,
    tight,
    adjacent,
  };
}

// ── roles ──────────────────────────────────────────────────────────────────

export const isHeadRole = (r?: string | null) => r === 'Exam Supervisor' || r === 'Invigilator / Exam Supervisor';
export const isAssistRole = (r?: string | null) => r === 'Invigilator' || r === 'Invigilator / Exam Supervisor';
export const isCommittees = (st: Staff) => st.supervision_role === 'Committees Supervisor';
/** Staff who joined this year have a three- or four-part name; the older staff have two parts. */
export const isNewStaff = (st: Staff) => (st.name || '').trim().split(/\s+/).filter(Boolean).length >= 3;

/**
 * Whether `st` may fill a place of this role: 0 = yes, null = never. Roles are never relaxed: an Invigilator is
 * never an Exam Supervisor (a chemist can never be one), and an Exam Supervisor (a Teaching Assistant) is never an
 * Invigilator. A Demonstrator is whichever of the two the profile says.
 */
export function candidateCost(role: PositionRole, st: Staff, _strictRoles?: boolean): 0 | null {
  if (role === 'cs') return isCommittees(st) ? 0 : null;
  if (isCommittees(st)) return null;
  if (role === 'head') return isHeadRole(st.supervision_role) ? 0 : null;
  return isAssistRole(st.supervision_role) ? 0 : null;
}

/** The engine's own hard availability rules for one person in one room, ignoring other assignments */
export function isStaticallyAvailable(ctx: OptContext, st: Staff, g: GroupInfo): boolean {
  const adjusted: ExamSession = { ...g.sample, student_count: g.students };
  return isStaffAvailable(
    st, adjusted, [], ctx.sessions, ctx.config.constraints, ctx.allDates, g.room,
    [], ctx.config.calendarRules, undefined, false, true, false, ctx.rooms, true
  ).available;
}

/** Peer group of a person, as the engine's fairness report counts it */
export const cohortOf = (st: Staff) => fairnessGroupOf(st);

/** most distinct days per academic week the engine lets this person work */
export function maxDaysPerWeek(st: Staff, config: AutoAssignConfig): number {
  const ft = config.constraints.custom_days_per_week ?? 5;
  const pt = Math.min(3, Math.max(1, config.constraints.max_days_per_week_pt ?? 3));
  let cap = st.employment_status === 'Part-time' ? pt : ft;
  if (st.working_days && st.working_days.length > 0) cap = Math.min(cap, st.working_days.length);
  return cap;
}

/** preferred weekly limit in minutes */
export function weeklyMinutesLimit(st: Staff, config: AutoAssignConfig): number {
  const c = config.constraints;
  let limit = (st.employment_status === 'Full-time' ? (c.max_hours_per_week_ft || 16) : (c.max_hours_per_week_pt || 8)) * 60;
  if (st.job_title === 'Chemist') limit = (c.max_hours_per_week_chemist || 20) * 60;
  return limit;
}

/** Maps a stored assignment role to the optimizer's three kinds of duty */
export const roleKind = (role: string): PositionRole | 'committees' | null => {
  if (role === 'Exam_Supervisor' || role === 'Head_Supervisor') return 'head';
  if (role === 'Assistant' || role === 'Invigilator') return 'assist';
  if (role === 'Committees_Supervisor') return 'committees';
  return null;
};