import { describe, expect, it } from 'vitest';
import type { Assignment, ExamSession, Room, Staff } from '@/types/database.types';
import { buildAssignRunSettings } from '@/lib/algorithms/assign-config';
import { buildPeriodReports } from './period-report';

const person = (id: string, supervision_role: Staff['supervision_role'], job_title: Staff['job_title'], over: Partial<Staff> = {}): Staff => ({
  id, name: id, email: '', job_title, current_score: 0, free_staff_score: 0, employment_status: 'Full-time', availability_status: 'Available',
  working_days: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'], specific_off_dates: [], specific_standard_off_dates: [],
  is_feeding_mother: false, feeding_mother_days: 0, has_health_issue: false, is_overloaded: false, overload_percentage: 0,
  supervision_role, can_supervise_oral: true, created_at: '', updated_at: '', ...over,
} as Staff);

const room = (id: string): Room => ({ id, room_name: id, max_capacity: 80, building: 'M', floor: 1, is_active: true, created_at: '', building_code: 'M' } as Room);
const exam = (id: string, room_id: string): ExamSession => ({
  id, subject_name: id, exam_date: '2026-11-14', start_time: '09:00', end_time: '11:00', student_count: 20, room_id, exam_type: 'Final',
  program: null, student_start: null, student_end: null, is_locked: false, created_at: '', updated_at: '',
} as ExamSession);

describe('buildPeriodReports', () => {
  it('counts needs, who exists, who is usable and what is short, by kind of person', () => {
    const sessions = [exam('s1', 'r1'), exam('s2', 'r2')];
    const staff = [
      person('es1', 'Exam Supervisor', 'Teaching Assistant'),
      person('inv1', 'Invigilator', 'Chemist'),
      person('inv2', 'Invigilator', 'Chemist'),
      person('both1', 'Invigilator / Exam Supervisor', 'Demonstrator'),
      person('cs1', 'Committees Supervisor', 'Lecturer'),
      person('off1', 'Invigilator', 'Chemist', { specific_off_dates: ['2026-11-14'] }),
    ];
    const rows = [
      { exam_session_id: 's1', staff_id: 'es1', role: 'Exam_Supervisor' },
      { exam_session_id: 's1', staff_id: 'inv1', role: 'Assistant' },
      { exam_session_id: 's1', staff_id: 'cs1', role: 'Committees_Supervisor' },
      { exam_session_id: 's2', staff_id: 'cs1', role: 'Committees_Supervisor' },
    ] as Pick<Assignment, 'exam_session_id' | 'staff_id' | 'role'>[];
    const config = buildAssignRunSettings({ body: { assignmentScope: 'all' }, activePeriod: null }).config;

    const reports = buildPeriodReports({ sessions, staff, rooms: [room('r1'), room('r2')], config, rows, reserves: [] });
    const r = reports.get('2026-11-14-1')!;

    expect(r.rooms).toBe(2);
    expect(r.need.head).toBe(2); // one Exam Supervisor per room
    expect(r.placed).toEqual({ es: 1, inv: 1, both: 0, cs: 1 });
    expect(r.short.head).toBe(1); // room 2 has no Exam Supervisor
    expect(r.poolDay.inv).toBe(2); // the person on leave is not in the pool of that day
    expect(r.usable.inv).toBe(1); // inv2 is free; inv1 is already used
    expect(r.usable.both).toBe(1);
  });
});
