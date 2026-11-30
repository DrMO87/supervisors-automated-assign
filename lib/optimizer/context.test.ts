import { describe, expect, it } from 'vitest';
import type { Staff } from '@/types/database.types';
import { candidateCost } from './context';

const person = (job_title: Staff['job_title'], supervision_role: Staff['supervision_role']) => ({ job_title, supervision_role } as Staff);

describe('roles are never bent', () => {
  it('a chemist (Invigilator) can be an Invigilator but never an Exam Supervisor', () => {
    expect(candidateCost('assist', person('Chemist', 'Invigilator'))).toBe(0);
    expect(candidateCost('head', person('Chemist', 'Invigilator'))).toBeNull();
  });

  it('a Teaching Assistant (Exam Supervisor) is never an Invigilator', () => {
    expect(candidateCost('head', person('Teaching Assistant', 'Exam Supervisor'))).toBe(0);
    expect(candidateCost('assist', person('Teaching Assistant', 'Exam Supervisor'))).toBeNull();
  });

  it('a Demonstrator is whichever the profile says', () => {
    expect(candidateCost('assist', person('Demonstrator', 'Invigilator'))).toBe(0);
    expect(candidateCost('head', person('Demonstrator', 'Invigilator'))).toBeNull();
    expect(candidateCost('head', person('Demonstrator', 'Invigilator / Exam Supervisor'))).toBe(0);
    expect(candidateCost('assist', person('Demonstrator', 'Invigilator / Exam Supervisor'))).toBe(0);
  });

  it('Committees Supervisors only cover committee blocks', () => {
    expect(candidateCost('cs', person('Lecturer', 'Committees Supervisor'))).toBe(0);
    expect(candidateCost('head', person('Lecturer', 'Committees Supervisor'))).toBeNull();
    expect(candidateCost('assist', person('Lecturer', 'Committees Supervisor'))).toBeNull();
    expect(candidateCost('cs', person('Chemist', 'Invigilator'))).toBeNull();
  });
});
