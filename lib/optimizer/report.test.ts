import { describe, expect, it } from 'vitest';
import { decideVerdict } from './report';
import type { SolverResult, TimetableMetrics } from './types';

const metrics = (over: Partial<TimetableMetrics> = {}): TimetableMetrics => ({
  hardViolations: 0, shortPlaces: 0, actingPlacements: 0, newStaffAsHead: 0, unfilled: [], consecutiveShifts: 0, crossBuildingMoves: 0, runningPeople: 0,
  extraDailyShifts: 0, extraDailyShifts2: 0, overHours15: 0, overHoursStaff: 0, feedingOver: 0, staffDays: 0,
  cohortsAboveCap: 0, capExcess: 0, spreadSum: 0, largestSpread: 0, imbalance: 0, cohorts: [], score: 1000,
  examples: { hard: [], consecutive: [], crossBuilding: [], short: [] },
  ...over,
});
const solved: SolverResult = { status: 'FEASIBLE', picks: [[0, 0]] };

describe('decideVerdict', () => {
  it('is better when the score is lower and nothing is lost', () => {
    expect(decideVerdict(metrics({ score: 1000 }), metrics({ score: 900 }), solved, 1)).toBe('better');
  });

  it('is never better when it leaves more places empty, even if the score looks lower', () => {
    expect(decideVerdict(metrics({ score: 1000, hardViolations: 59 }), metrics({ score: 10, shortPlaces: 200 }), solved, 1)).toBe('worse');
  });

  it('is worse when it breaks more hard rules', () => {
    expect(decideVerdict(metrics({ score: 1000 }), metrics({ score: 900, hardViolations: 3 }), solved, 1)).toBe('worse');
  });

  it('is equal when nothing changes', () => {
    expect(decideVerdict(metrics(), metrics(), solved, 1)).toBe('equal');
  });
});
