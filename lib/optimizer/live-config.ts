import type { AutoAssignConfig } from '@/lib/algorithms/auto-assignment';
import { buildAssignRunSettings } from '@/lib/algorithms/assign-config';

/** The run settings of the schedule screen (same rules as the standard assignment), from the loaded settings */
export function buildLiveConfig(
  systemSettings: Array<{ setting_key: string; setting_value: unknown }>,
  activePeriod: any
): AutoAssignConfig {
  const get = (key: string) => systemSettings.find((x) => x.setting_key === key)?.setting_value as any;
  return buildAssignRunSettings({
    body: { assignmentScope: activePeriod?.semester_type === 'Midterm' ? 'midterm' : 'all' },
    activePeriod,
    savedConstraints: get('scheduling_constraints'),
    savedRatios: get('staffing_ratios'),
    calendarRules: get('calendar_rules'),
  }).config;
}
