import type {
  SchedulingConstraintsConfig,
  StaffAvailabilityPolicy,
  StaffingRatiosConfig,
} from '@/types/database.types';
import type { AutoAssignConfig } from '@/lib/algorithms/auto-assignment';

/**
 * Builds the run settings (constraints, ratios, scope flags) of an auto-assignment run from the request body,
 * the active exam period and the saved settings.
 *
 * Shared by the standard auto-assign route and the Dr. Mo Optimization step so that both always run under
 * exactly the same rules.
 */

export const DEFAULT_STAFFING_RATIOS: StaffingRatiosConfig = {
  ranges: [
    { min: 1, max: 9, head_supervisors: 1, assistants: 0 },
    { min: 10, max: 30, head_supervisors: 1, assistants: 1 },
    { min: 31, max: 50, head_supervisors: 1, assistants: 2 },
    { min: 51, max: 60, head_supervisors: 1, assistants: 3 },
    { min: 61, max: 9999, head_supervisors: 1, assistants: 4 },
  ],
};

export interface AssignRunSettings {
  config: AutoAssignConfig;
  constraints: SchedulingConstraintsConfig;
  staffingRatios: StaffingRatiosConfig;
  calendarRules: any[];
  isMidtermOnly: boolean;
  isFinalOnly: boolean;
  isOralOnly: boolean;
  isReserveOnly: boolean;
}

export function buildAssignRunSettings(input: {
  body: any;
  activePeriod: any;
  savedConstraints?: Partial<SchedulingConstraintsConfig> | null;
  savedRatios?: StaffingRatiosConfig | null;
  calendarRules?: any[] | null;
}): AssignRunSettings {
  const { body = {}, activePeriod } = input;
  const savedConstraints: Partial<SchedulingConstraintsConfig> = input.savedConstraints || {};
  const staffingRatios: StaffingRatiosConfig = input.savedRatios || DEFAULT_STAFFING_RATIOS;
  const { assignmentScope, onlyOral } = body;

  // Midterm sessions (or an explicit midterm scope) use their own rules
  const isMidtermOnly =
    assignmentScope === 'midterm' ||
    activePeriod?.semester_type === 'Midterm' ||
    activePeriod?.period_type === 'midterm';
  const isFinalOnly = !isMidtermOnly && assignmentScope === 'final';
  const isOralOnly = !isMidtermOnly && (assignmentScope === 'oral' || !!onlyOral);
  const isReserveOnly = assignmentScope === 'reserve';

  const shouldIgnoreStaffDays = body.ignoreStaffAvailableDays !== undefined
    ? Boolean(body.ignoreStaffAvailableDays)
    : (activePeriod?.ignore_staff_working_days ?? savedConstraints.ignore_staff_working_days ?? false);

  const effectiveMaxDaysPerWeek = body.maxDaysPerWeek !== undefined
    ? Number(body.maxDaysPerWeek)
    : (activePeriod?.custom_days_per_week ?? savedConstraints.custom_days_per_week ?? 5);

  const effectiveAvailabilityPolicy: StaffAvailabilityPolicy =
    body.availabilityPolicy ||
    activePeriod?.availability_policy ||
    (shouldIgnoreStaffDays ? 'cap_days_per_week' : (savedConstraints.availability_policy || 'respect_all_off_days'));

  const effectiveEnforceStrictRoles = body.enforceStrictRoles !== undefined
    ? Boolean(body.enforceStrictRoles)
    : (savedConstraints.enforce_strict_roles ?? true);

  const effectiveOralMode = body.oralExamAssignmentMode ||
    activePeriod?.oral_exam_assignment_mode ||
    savedConstraints.oral_exam_assignment_mode ||
    'combined';

  const constraints: SchedulingConstraintsConfig = {
    allow_consecutive_shifts: savedConstraints.allow_consecutive_shifts ?? false,
    consecutive_shifts_policy: body.consecutiveShiftsPolicy ||
      savedConstraints.consecutive_shifts_policy ||
      (savedConstraints.allow_consecutive_shifts ? 'allow' : 'avoid'),
    max_hours_per_week_ft: savedConstraints.max_hours_per_week_ft ?? 16,
    max_hours_per_week_pt: savedConstraints.max_hours_per_week_pt ?? 8,
    max_hours_per_week_chemist: savedConstraints.max_hours_per_week_chemist ?? 20,
    enforce_strict_roles: effectiveEnforceStrictRoles,
    max_rooms_per_lecturer: savedConstraints.max_rooms_per_lecturer ?? 3,
    max_floors_per_supervisor: body.maxFloorsPerSupervisor !== undefined
      ? Number(body.maxFloorsPerSupervisor)
      : (savedConstraints.max_floors_per_supervisor ?? 2),
    require_committees_supervisors: body.requireCommitteesSupervisors !== undefined
      ? Boolean(body.requireCommitteesSupervisors)
      : (savedConstraints.require_committees_supervisors !== false),
    reserve_supervisors_target: body.reserveSupervisorsTarget !== undefined
      ? Number(body.reserveSupervisorsTarget)
      : (activePeriod?.reserve_supervisors_target ?? savedConstraints.reserve_supervisors_target ?? 3),
    reserve_assistants_target: body.reserveAssistantsTarget !== undefined
      ? Number(body.reserveAssistantsTarget)
      : (activePeriod?.reserve_assistants_target ?? savedConstraints.reserve_assistants_target ?? 3),
    reserve_deprioritize_chemists_p2: body.reserveDeprioritizeChemistsP2 !== undefined
      ? Boolean(body.reserveDeprioritizeChemistsP2)
      : (savedConstraints.reserve_deprioritize_chemists_p2 !== false),
    oral_exam_assignment_mode: effectiveOralMode,
    max_score_delta_from_average: body.maxPeerScoreSpread !== undefined
      ? Number(body.maxPeerScoreSpread)
      : (body.maxScoreDelta !== undefined
        ? Number(body.maxScoreDelta)
        : (savedConstraints.max_score_delta_from_average ?? 3)),
    ignore_working_days_if_specific_dates: savedConstraints.ignore_working_days_if_specific_dates ?? true,
    availability_policy: effectiveAvailabilityPolicy,
    ignore_staff_working_days: shouldIgnoreStaffDays,
    custom_days_per_week: effectiveMaxDaysPerWeek,
    max_days_per_week_pt: body.maxDaysPerWeekPT !== undefined
      ? Number(body.maxDaysPerWeekPT)
      : (savedConstraints.max_days_per_week_pt ?? 3),
    max_daily_shifts: body.maxDailyShifts !== undefined ? Number(body.maxDailyShifts) : (savedConstraints.max_daily_shifts ?? 2),
    max_weekly_reserves: body.maxWeeklyReserves !== undefined ? Number(body.maxWeeklyReserves) : (savedConstraints.max_weekly_reserves ?? 2),
  };

  const calendarRules = input.calendarRules || [];
  const config: AutoAssignConfig = {
    ratios: staffingRatios,
    constraints,
    calendarRules,
    availabilityPolicy: effectiveAvailabilityPolicy,
    ignoreStaffAvailableDays: shouldIgnoreStaffDays,
    maxDaysPerWeek: effectiveMaxDaysPerWeek,
    isMidterm: isMidtermOnly,
  };

  return { config, constraints, staffingRatios, calendarRules, isMidtermOnly, isFinalOnly, isOralOnly, isReserveOnly };
}
