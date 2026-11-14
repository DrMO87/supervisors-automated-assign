import { describe, expect, it } from 'vitest';
import {
  calculateRequiredStaff,
  getAcademicWeekKey,
  resolveAvailabilityPolicy,
} from './auto-assignment';

const noRanges = { ranges: [] } as any;

const customRanges = {
  ranges: [
    { min: 1, max: 20, head_supervisors: 1, assistants: 1 },
    { min: 21, max: 40, head_supervisors: 1, assistants: 2 },
  ],
} as any;

describe('getAcademicWeekKey', () => {
  it('returns the same date for a Saturday', () => {
    expect(getAcademicWeekKey('2024-06-01')).toBe('2024-06-01');
    expect(getAcademicWeekKey('2024-06-08')).toBe('2024-06-08');
  });

  it('maps Sunday to Friday back to the preceding Saturday', () => {
    expect(getAcademicWeekKey('2024-06-02')).toBe('2024-06-01');
    expect(getAcademicWeekKey('2024-06-05')).toBe('2024-06-01');
    expect(getAcademicWeekKey('2024-06-07')).toBe('2024-06-01');
  });

  it('crosses month boundaries', () => {
    expect(getAcademicWeekKey('2024-07-02')).toBe('2024-06-29');
  });
});

describe('calculateRequiredStaff', () => {
  it('uses the built-in tiers when no ranges are configured', () => {
    expect(calculateRequiredStaff(9, noRanges)).toEqual({ headSupervisors: 1, assistants: 0 });
    expect(calculateRequiredStaff(30, noRanges)).toEqual({ headSupervisors: 1, assistants: 1 });
    expect(calculateRequiredStaff(50, noRanges)).toEqual({ headSupervisors: 1, assistants: 2 });
    expect(calculateRequiredStaff(60, noRanges)).toEqual({ headSupervisors: 1, assistants: 3 });
    expect(calculateRequiredStaff(61, noRanges)).toEqual({ headSupervisors: 1, assistants: 4 });
  });

  it('gives an oral exam exactly one assistant and no head supervisor', () => {
    expect(calculateRequiredStaff(45, customRanges, true)).toEqual({ headSupervisors: 0, assistants: 1 });
  });

  it('picks the configured range containing the student count', () => {
    expect(calculateRequiredStaff(20, customRanges)).toEqual({ headSupervisors: 1, assistants: 1 });
    expect(calculateRequiredStaff(21, customRanges)).toEqual({ headSupervisors: 1, assistants: 2 });
  });

  it('handles counts outside the configured ranges', () => {
    expect(calculateRequiredStaff(0, customRanges)).toEqual({ headSupervisors: 1, assistants: 0 });
    expect(calculateRequiredStaff(100, customRanges)).toEqual({ headSupervisors: 1, assistants: 2 });
  });

  it('applies a calendar rule override only inside its date range', () => {
    const rules = [
      {
        apply_staffing_ratios: true,
        start_date: '2024-06-01',
        end_date: '2024-06-07',
        staffing_ratios: [{ min: 1, max: 999, head_supervisors: 2, assistants: 5 }],
      },
    ] as any;

    expect(calculateRequiredStaff(25, customRanges, false, '2024-06-03', rules)).toEqual({
      headSupervisors: 2,
      assistants: 5,
    });
    expect(calculateRequiredStaff(25, customRanges, false, '2024-06-10', rules)).toEqual({
      headSupervisors: 1,
      assistants: 2,
    });
  });
});

describe('resolveAvailabilityPolicy', () => {
  it('defaults to respecting all off days with a five-day week', () => {
    expect(resolveAvailabilityPolicy(null)).toEqual({ policy: 'respect_all_off_days', custom_days_per_week: 5 });
    expect(resolveAvailabilityPolicy({})).toEqual({ policy: 'respect_all_off_days', custom_days_per_week: 5 });
  });

  it('maps the legacy flags to the matching policy', () => {
    expect(resolveAvailabilityPolicy({ ignore_staff_working_days: true } as any).policy).toBe('cap_days_per_week');
    expect(resolveAvailabilityPolicy({ ignore_working_days_if_specific_dates: true } as any).policy).toBe(
      'smart_dates_priority'
    );
  });

  it('prefers an explicit policy over the legacy flags', () => {
    expect(
      resolveAvailabilityPolicy({
        availability_policy: 'smart_dates_priority',
        ignore_staff_working_days: true,
        custom_days_per_week: 4,
      } as any)
    ).toEqual({ policy: 'smart_dates_priority', custom_days_per_week: 4 });
  });
});
