import type { ExamSession, PeriodFreeStaff, Room, Staff } from '@/types/database.types';
import { getAcademicWeekKey, type AutoAssignConfig } from '@/lib/algorithms/auto-assignment';
import { cohortOf, maxDaysPerWeek, prepareContext } from '@/lib/optimizer/context';
import { evaluateTimetable } from '@/lib/optimizer/evaluate';
import { buildEvalModel } from '@/lib/optimizer/model-builder';
import { buildPeriodReports, roleGroupOf, type PeopleCount, type PeriodReport, type PlainAssignment } from '@/lib/optimizer/period-report';
import type { TimetableMetrics } from '@/lib/optimizer/types';
import { isRegularStaff, partialReasons } from '@/lib/utils/staff-standing';

// The numbers behind the Analytics page. They come from the SAME measurements as the schedule screen and the
// Dr. Mo Optimization report (period reports and the timetable evaluation), so every screen tells the same story.
// Everything is computed per academic week (the unit the assignment engine works in) and added up on the page.

export interface PersonLoad {
  id: string;
  name: string;
  cohort: string;
  role: string;
  employment: string;
  /** not on a normal full week: part-time, off days, specific off dates or overload */
  partial: boolean;
  partialWhy: string;
  /** distinct periods worked (the engine's workload score for room duties) */
  shifts: number;
  days: number;
  maxDays: number;
}

/** Two periods less than 15 minutes apart: nobody can supervise a room in both, so they need different supervisors */
export interface BackToBackPressure {
  date: string;
  fromPeriod: number;
  toPeriod: number;
  /** Exam Supervisor places of the two periods together */
  needed: number;
  /** people who can be an Exam Supervisor that day (Exam Supervisor + Both) */
  available: number;
}

export interface WeekAnalytics {
  weekStart: string;
  days: number;
  sessions: number;
  /** a room in a period (several exams in one room at one time count once) */
  roomSlots: number;
  /** places the rooms need: Exam Supervisor, Invigilator, Committees blocks */
  need: { head: number; assist: number; cs: number };
  short: { head: number; assist: number; cs: number };
  periods: PeriodReport[];
  metrics: TimetableMetrics;
  hasAssignments: boolean;
  people: PersonLoad[];
  /** people available to the engine, by kind */
  staffByRole: PeopleCount;
  pressure: BackToBackPressure[];
  roomUsage: Array<{ name: string; count: number }>;
}

export function buildScheduleAnalytics(input: {
  sessions: ExamSession[];
  staff: Staff[];
  rooms: Room[];
  assignments: PlainAssignment[];
  reserves: PeriodFreeStaff[];
  config: AutoAssignConfig;
}): WeekAnalytics[] {
  const { sessions, rooms, config } = input;
  const staff = input.staff.filter((s) => s.availability_status === 'Available');
  const byWeek = new Map<string, ExamSession[]>();
  for (const s of sessions) {
    if (!s.exam_date) continue;
    const key = getAcademicWeekKey(s.exam_date.slice(0, 10));
    if (!byWeek.has(key)) byWeek.set(key, []);
    byWeek.get(key)!.push(s);
  }

  const out: WeekAnalytics[] = [];
  for (const weekStart of [...byWeek.keys()].sort()) {
    const weekSessions = byWeek.get(weekStart)!;
    const ids = new Set(weekSessions.map((s) => s.id));
    const rows = input.assignments.filter((a) => ids.has(a.exam_session_id));
    const dates = new Set(weekSessions.map((s) => s.exam_date.slice(0, 10)));
    const reserves = input.reserves.filter((r) => dates.has(r.exam_date?.slice(0, 10)));

    const ctx = prepareContext({ sessions: weekSessions, staff, rooms, config, scope: {} });
    const metrics = evaluateTimetable(ctx, buildEvalModel(ctx), rows as never);
    const reports = buildPeriodReports({ sessions: weekSessions, staff, rooms, config, rows, reserves });
    const periods = [...reports.values()].sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

    // what each person does this week
    const slotsOf = new Map<string, Set<number>>();
    const datesOf = new Map<string, Set<string>>();
    for (const a of rows) {
      const slot = ctx.slotOfSession.get(a.exam_session_id);
      if (slot === undefined) continue;
      if (!slotsOf.has(a.staff_id)) slotsOf.set(a.staff_id, new Set());
      slotsOf.get(a.staff_id)!.add(slot);
      if (!datesOf.has(a.staff_id)) datesOf.set(a.staff_id, new Set());
      datesOf.get(a.staff_id)!.add(ctx.slots[slot].date);
    }
    const people: PersonLoad[] = ctx.staff
      .filter((s) => (s.working_days?.length || 0) > 0)
      .map((s) => ({
        id: s.id,
        name: s.name,
        cohort: cohortOf(s),
        role: s.supervision_role,
        employment: s.employment_status,
        partial: !isRegularStaff(s),
        partialWhy: partialReasons(s).join(', '),
        shifts: slotsOf.get(s.id)?.size || 0,
        days: datesOf.get(s.id)?.size || 0,
        maxDays: maxDaysPerWeek(s, config),
      }));

    const staffByRole: PeopleCount = { es: 0, inv: 0, both: 0, cs: 0 };
    for (const s of ctx.staff) {
      const g = roleGroupOf(s);
      if (g) staffByRole[g]++;
    }

    const poolOf = new Map(periods.map((p) => [`${p.date}-${p.period}`, p]));
    const pressure: BackToBackPressure[] = [];
    for (const [a, b] of ctx.tight) {
      const pa = poolOf.get(`${ctx.slots[a].date}-${ctx.slots[a].period}`);
      const pb = poolOf.get(`${ctx.slots[b].date}-${ctx.slots[b].period}`);
      if (!pa || !pb) continue;
      pressure.push({
        date: pa.date,
        fromPeriod: pa.period,
        toPeriod: pb.period,
        needed: pa.need.head + pb.need.head,
        available: pa.poolDay.es + pa.poolDay.both,
      });
    }

    const usage = new Map<string, number>();
    for (const g of ctx.groups) usage.set(g.roomName || 'Unknown', (usage.get(g.roomName || 'Unknown') || 0) + 1);

    const sum = (pick: (p: PeriodReport) => number) => periods.reduce((n, p) => n + pick(p), 0);
    out.push({
      weekStart,
      days: ctx.days.length,
      sessions: weekSessions.length,
      roomSlots: ctx.groups.length,
      need: { head: sum((p) => p.need.head), assist: sum((p) => p.need.assist), cs: sum((p) => p.need.cs) },
      short: { head: sum((p) => p.short.head), assist: sum((p) => p.short.assist), cs: sum((p) => p.short.cs) },
      periods,
      metrics,
      hasAssignments: rows.length > 0,
      people,
      staffByRole,
      pressure,
      roomUsage: [...usage.entries()].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count),
    });
  }
  return out;
}
