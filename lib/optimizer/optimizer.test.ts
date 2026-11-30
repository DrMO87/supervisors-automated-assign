import { describe, expect, it } from 'vitest';
import type { Assignment, ExamSession, Room, Staff } from '@/types/database.types';
import { buildAssignRunSettings } from '@/lib/algorithms/assign-config';
import { optimizeWeek, validateOptimizedRows, type WeekData } from './run';
import { optimizerStatus, runSolver } from './runner';

// A small but realistic week: 6 exam days, 4 periods a day (15 minutes apart, so back-to-back shifts across
// buildings are possible), rooms in four buildings, a mix of Exam Supervisors, Invigilators and Committees Supervisors.

const DAYS = ['2026-06-20', '2026-06-21', '2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25'];
const DAY_NAMES = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [['09:00', '11:00'], ['11:15', '13:15'], ['13:30', '15:30'], ['15:45', '17:45']];

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function makeWeek(seed = 7, roomsPerPeriod = 7): WeekData {
  const r = rng(seed);
  const buildings = ['M', 'P', 'A', 'B'];
  const rooms: Room[] = [];
  for (const b of buildings) for (let f = 1; f <= 2; f++) for (let n = 1; n <= 4; n++) {
    rooms.push({ id: `room-${b}${f}0${n}`, room_name: `${b}${f}0${n}`, max_capacity: 80, building: b, floor: f, is_active: true, created_at: '', building_code: b } as Room);
  }
  const sessions: ExamSession[] = [];
  let k = 0;
  DAYS.forEach((date) => PERIODS.forEach(([start, end]) => {
    const used = new Set<number>();
    while (used.size < roomsPerPeriod) used.add(Math.floor(r() * rooms.length));
    for (const ri of used) {
      sessions.push({
        id: `s${k++}`, subject_name: `Course ${k}`, exam_date: date, start_time: start, end_time: end,
        student_count: 15 + Math.floor(r() * 70), room_id: rooms[ri].id, exam_type: 'Final', program: null,
        student_start: null, student_end: null, is_locked: false, created_at: '', updated_at: '',
      });
    }
  }));

  const staff: Staff[] = [];
  const add = (n: number, role: Staff['supervision_role'], title: Staff['job_title'], prefix: string) => {
    for (let i = 0; i < n; i++) {
      const off = r() < 0.25 ? DAY_NAMES[Math.floor(r() * DAY_NAMES.length)] : null;
      staff.push({
        id: `${prefix}${i}`, name: `${prefix} ${i}`, email: '', job_title: title, current_score: 0, free_staff_score: 0,
        employment_status: 'Full-time', availability_status: 'Available',
        working_days: DAY_NAMES.filter((d) => d !== off), specific_off_dates: [], specific_standard_off_dates: [],
        is_feeding_mother: false, feeding_mother_days: 0, has_health_issue: false, is_overloaded: false, overload_percentage: 0,
        supervision_role: role, can_supervise_oral: true, created_at: '', updated_at: '',
      } as Staff);
    }
  };
  add(22, 'Invigilator', 'Teaching Assistant', 'ta');
  add(14, 'Invigilator', 'Demonstrator', 'de');
  add(10, 'Invigilator', 'Chemist', 'ch');
  add(10, 'Exam Supervisor', 'Lecturer', 'lec');
  add(8, 'Exam Supervisor', 'Demonstrator', 'des');
  add(4, 'Invigilator / Exam Supervisor', 'Teaching Assistant', 'dual');
  add(5, 'Committees Supervisor', 'Lecturer', 'cs');

  const settings = buildAssignRunSettings({ body: { assignmentScope: 'all' }, activePeriod: null, savedConstraints: {}, savedRatios: null, calendarRules: [] });
  return { sessions, staff, rooms, config: settings.config, existing: [] as Assignment[], reserves: [], scope: {} };
}

describe('Dr. Mo Optimization (end to end, local engine)', async () => {
  const dbg = process.env.OPT_DEBUG ? it : it.skip;
  dbg('debug: lighter week, solver components vs evaluator', async () => {
    const data = makeWeek(11, 4);
    let captured: any = null;
    const out = await optimizeWeek(data, { timeLimitSec: 20, solve: async (m) => { captured = await runSolver(m); return captured; } });
    for (const r of out.report.rows) console.log(r.label + ': ' + r.before + ' -> ' + r.after);
    console.log('verdict', out.report.verdict, 'score', out.report.baseline.score, '->', out.report.optimized.score, 'solverObjective', captured.objective);
    console.log('solver components', JSON.stringify(captured.components));
    if (process.env.OPT_DUMP) (await import('node:fs')).writeFileSync(process.env.OPT_DUMP, JSON.stringify({ success: true, label: 'Sat, 20 Jun 2026', ...out }));
  }, 120_000);
  const status = await optimizerStatus();
  const run = status.available ? it : it.skip;

  run('never breaks a hard rule and never scores worse than the standard engine', async () => {
    const data = makeWeek();
    const out = await optimizeWeek(data, { timeLimitSec: 25, solve: (m) => runSolver(m) });
    expect(out.optimized).not.toBeNull();
    const { report } = out;
    console.log(JSON.stringify(report.rows.map((x) => `${x.label}: ${x.before} -> ${x.after}`), null, 1));
    console.log('verdict', report.verdict, 'score', report.baseline.score, '->', report.optimized.score, 'changed', report.changedPlaces, '/', report.totalPlaces, report.solver);
    const hard = report.rows.find((x) => x.key === 'hard')!;
    expect(hard.after).toBe(0);
    const roleRow = report.rows.find((x) => x.key === 'acting')!;
    expect(roleRow.before).toBe(0); // the standard engine never bends a role
    expect(roleRow.after).toBe(0);
    const shortRow = report.rows.find((x) => x.key === 'short')!;
    expect(shortRow.after).toBeLessThanOrEqual(shortRow.before);
    expect(report.optimized.score).toBeLessThanOrEqual(report.baseline.score);
    expect(['better', 'equal']).toContain(report.verdict);

    // the browser-side payload passes the server-side re-check
    const check = validateOptimizedRows(data, out.optimized!.assignments);
    expect(check.ok).toBe(true);
  }, 180_000);
});

