import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { isSuperAdminEmail } from '@/lib/config/super-admins';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/client';
import { buildAssignRunSettings } from '@/lib/algorithms/assign-config';
import { enrichStaffWithAllowedBuildings } from '@/lib/utils/staff-medical-buildings';
import type { Assignment, ExamSession, PeriodFreeStaff, Room, Staff } from '@/types/database.types';
import type { WeekData } from './run';

// Server-side helpers shared by the Dr. Mo Optimization routes. Super administrators only.

/** Returns the signed-in super administrator's email, or the response to send back instead */
export async function requireSuperAdmin(): Promise<{ email: string } | NextResponse> {
  const supabaseAuth = createRouteHandlerClient({ cookies });
  const { data: { session } } = await supabaseAuth.auth.getSession();
  const email = session?.user?.email?.toLowerCase();
  if (!session || !isSuperAdminEmail(email)) {
    return NextResponse.json({ error: 'Unauthorized Access. Super Administrators only.' }, { status: 403 });
  }
  if (!isSupabaseConfigured() || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase is not configured. Please set up your environment variables.' }, { status: 503 });
  }
  return { email: email! };
}

export class HttpError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface LoadedWeek {
  data: WeekData;
  startStr: string;
  endStr: string;
  label: string;
}

/** Date range of the academic week that starts on `weekStart` (7 days, end exclusive) */
export function weekRange(weekStart: string): { startStr: string; endStr: string; label: string } {
  const startDate = new Date(weekStart);
  const startStr = weekStart.includes('T')
    ? startDate.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
    : weekStart.split('T')[0];
  const [y, m, d] = startStr.split('-').map(Number);
  const endStr = new Date(Date.UTC(y, m - 1, d + 7)).toISOString().split('T')[0];
  const label = startDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' });
  return { startStr, endStr, label };
}

/**
 * Loads one week exactly the way the standard auto-assign route does (same queries, same settings, same scope),
 * so the optimization step sees the same world the standard engine saw.
 */
export async function loadWeek(body: any): Promise<LoadedWeek> {
  const db = supabaseAdmin!;
  const weekStart: string | undefined = body?.weekStart;
  if (!weekStart) throw new HttpError('weekStart is required', 400);
  const { startStr, endStr, label } = weekRange(weekStart);

  const [
    staffRes, reservesRes, sessionsRes, assignmentsRes, roomsRes,
    ratiosRes, constraintsRes, calendarRes, activePeriodRes, activePeriodSettingRes, buildingsRes,
  ] = await Promise.all([
    db.from('staff').select('*').eq('availability_status', 'Available').limit(10000),
    db.from('period_free_staff').select('*').gte('exam_date', startStr).lt('exam_date', endStr).limit(10000),
    db.from('exam_sessions').select('*').gte('exam_date', startStr).lt('exam_date', endStr).eq('is_locked', false).limit(10000),
    db.from('assignments').select('*, exam_sessions!inner(exam_date)')
      .gte('exam_sessions.exam_date', startStr).lt('exam_sessions.exam_date', endStr).limit(10000),
    db.from('rooms').select('*').limit(10000),
    db.from('system_settings').select('*').eq('setting_key', 'staffing_ratios').single(),
    db.from('system_settings').select('*').eq('setting_key', 'scheduling_constraints').single(),
    db.from('system_settings').select('*').eq('setting_key', 'calendar_rules').single(),
    db.from('exam_periods').select('*').eq('is_active', true).maybeSingle(),
    db.from('system_settings').select('*').eq('setting_key', 'active_exam_period').maybeSingle(),
    db.from('system_settings').select('*').eq('setting_key', 'staff_allowed_buildings').maybeSingle(),
  ]);

  for (const r of [staffRes, reservesRes, sessionsRes, assignmentsRes, roomsRes]) {
    if (r.error) throw new HttpError(r.error.message, 500);
  }

  const activePeriod = activePeriodRes.data || activePeriodSettingRes.data?.setting_value || null;
  const settings = buildAssignRunSettings({
    body,
    activePeriod,
    savedConstraints: constraintsRes.data?.setting_value,
    savedRatios: ratiosRes.data?.setting_value,
    calendarRules: calendarRes.data?.setting_value,
  });
  if (settings.isReserveOnly) throw new HttpError('Dr. Mo Optimization works on room assignments, not on reserves only.', 400);

  const allowedBuildings = (buildingsRes?.data?.setting_value as Record<string, string[]>) || {};
  const staff: Staff[] = enrichStaffWithAllowedBuildings((staffRes.data || []) as Staff[], allowedBuildings);

  const data: WeekData = {
    sessions: (sessionsRes.data || []) as ExamSession[],
    staff,
    rooms: (roomsRes.data || []) as Room[],
    config: settings.config,
    existing: (assignmentsRes.data || []) as Assignment[],
    reserves: (reservesRes.data || []) as PeriodFreeStaff[],
    scope: { onlyOral: settings.isOralOnly, onlyFinal: settings.isFinalOnly, onlyMidterm: settings.isMidtermOnly },
  };
  return { data, startStr, endStr, label };
}

export function errorResponse(error: unknown, fallback: string) {
  if (error instanceof HttpError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  const message = error instanceof Error ? error.message : fallback;
  console.error(fallback, error);
  return NextResponse.json({ success: false, error: message || fallback }, { status: 500 });
}
