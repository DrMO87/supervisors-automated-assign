import type { Assignment, ExamSession, Room, Staff } from '@/types/database.types';
import type { AutoAssignConfig } from '@/lib/algorithms/auto-assignment';
import { prepareContext } from './context';
import { evaluateTimetable } from './evaluate';
import { buildEvalModel } from './model-builder';
import type { TimetableMetrics } from './types';

/**
 * The same measurements as the Dr. Mo Optimization report, for the timetable currently saved for one week.
 * Cheap enough to run in the browser, so the schedule screen's counters can follow every change.
 */
export function computeLiveMetrics(args: {
  sessions: ExamSession[];
  staff: Staff[];
  rooms: Room[];
  config: AutoAssignConfig;
  rows: Assignment[];
}): TimetableMetrics {
  const ctx = prepareContext({ sessions: args.sessions, staff: args.staff, rooms: args.rooms, config: args.config, scope: {} });
  return evaluateTimetable(ctx, buildEvalModel(ctx), args.rows);
}
