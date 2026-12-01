import type { Staff } from '@/types/database.types';

// Fairness and day counts only mean something between people who are in the same position. A person who works
// part time, has chosen days off, has specific off dates, or carries an overload reduction is expected to do less,
// so putting them next to someone on a normal full week makes the gap and the day counts look wrong.

export const STANDARD_WORKING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export const PARTIAL_SUFFIX = ' (partial)';

/** Why a person is not on a normal full week; empty when they are */
export function partialReasons(st: Staff): string[] {
  const out: string[] = [];
  if (st.employment_status === 'Part-time') out.push('part-time');
  const days = st.working_days || [];
  if (days.length > 0 && STANDARD_WORKING_DAYS.some((d) => !days.includes(d))) out.push('off days');
  if ((st.specific_off_dates?.length || 0) + (st.specific_standard_off_dates?.length || 0) > 0) out.push('specific off dates');
  if (st.is_overloaded && (st.overload_percentage || 0) > 0) out.push('overload');
  return out;
}

/** true when the person attends normal full days (full-time, every standard day, no off dates, not overloaded) */
export const isRegularStaff = (st: Staff) => partialReasons(st).length === 0;

/** Peer group for fairness: the job title, split into regular and partial attendance */
export function fairnessGroupOf(st: Staff): string {
  const base = st.job_title || st.supervision_role || 'General';
  return isRegularStaff(st) ? base : base + PARTIAL_SUFFIX;
}

export const isPartialGroup = (name: string) => name.endsWith(PARTIAL_SUFFIX);
