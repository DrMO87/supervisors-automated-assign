import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/client';
import { logActivity } from '@/lib/utils/audit-logger';
import { createSnapshot } from '@/lib/utils/snapshot-helpers';
import { prepareContext } from '@/lib/optimizer/context';
import { validateOptimizedRows, type SlimAssignment } from '@/lib/optimizer/run';
import { errorResponse, HttpError, loadWeek, requireSuperAdmin } from '@/lib/optimizer/server';

export const dynamic = 'force-dynamic';

const ROLES = new Set(['Exam_Supervisor', 'Assistant', 'Committees_Supervisor']);

/**
 * Saves a timetable produced by Dr. Mo Optimization for one week. The server does not trust the browser: it loads the
 * week again, re-checks every hard rule on the submitted timetable, and refuses anything that breaks one.
 * It replaces exactly what a standard run would replace (the assignments of the sessions in scope and the week's
 * reserves), after taking the same safety snapshot.
 */
export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth instanceof NextResponse) return auth;
  const db = supabaseAdmin!;

  try {
    const body = await request.json();
    const submitted: SlimAssignment[] = Array.isArray(body.assignments) ? body.assignments : [];
    const reserves: Array<{ exam_date: string; period: number; start_time: string; staff_id: string; role: string }> =
      Array.isArray(body.reserves) ? body.reserves : [];
    if (submitted.length === 0) throw new HttpError('There is nothing to save.', 400);

    const { data, startStr, endStr, label } = await loadWeek(body);
    const ctx = prepareContext({ sessions: data.sessions, staff: data.staff, rooms: data.rooms, config: data.config, scope: data.scope });

    // ── never trust the payload: only known sessions in scope, known staff, known roles ──
    const staffIds = new Set(data.staff.map((s) => s.id));
    for (const r of submitted) {
      if (!ctx.inScopeSessionIds.has(r.exam_session_id)) throw new HttpError('The timetable contains a session that is not part of this run.', 422);
      if (!staffIds.has(r.staff_id)) throw new HttpError('The timetable contains a staff member who is not available.', 422);
      if (!ROLES.has(r.role)) throw new HttpError('The timetable contains an unknown role.', 422);
    }
    for (const r of reserves) {
      if (!staffIds.has(r.staff_id)) throw new HttpError('The reserve list contains a staff member who is not available.', 422);
    }
    const check = validateOptimizedRows(data, submitted);
    if (!check.ok) {
      const why = check.shortPlaces > check.baselineShortPlaces
        ? `it leaves ${check.shortPlaces} places without staff (the saved one has ${check.baselineShortPlaces})`
        : `it breaks ${check.hardViolations} hard rule(s), more than the saved one (${check.baselineHardViolations})`;
      throw new HttpError(`The optimized timetable was NOT saved: ${why}. ${check.examples[0] || ''}`.trim(), 422);
    }

    try {
      await createSnapshot();
    } catch (e) {
      console.warn('Failed to create snapshot before applying the optimized timetable', e);
    }

    // manual edits keep their flag when the same person stays in the same session
    const manualKeys = new Set(
      data.existing.filter((a) => a.is_manual_override).map((a) => `${a.exam_session_id}|${a.staff_id}`)
    );

    // ── replace what a standard run replaces ──
    const sessionIds = [...ctx.inScopeSessionIds];
    const rows = submitted.map((a) => ({
      exam_session_id: a.exam_session_id,
      staff_id: a.staff_id,
      role: a.role,
      is_manual_override: manualKeys.has(`${a.exam_session_id}|${a.staff_id}`),
    }));
    // What is saved now, kept so the week can be put back exactly if anything fails half way
    const previousRows = data.existing
      .filter((a) => ctx.inScopeSessionIds.has(a.exam_session_id))
      .map((a) => ({ exam_session_id: a.exam_session_id, staff_id: a.staff_id, role: a.role, is_manual_override: !!a.is_manual_override }));
    const previousReserves = data.reserves.map((r) => ({ exam_date: r.exam_date, period: r.period, start_time: r.start_time, staff_id: r.staff_id, role: r.role }));

    const insertAll = async (table: string, list: unknown[], size = 500) => {
      for (let i = 0; i < list.length; i += size) {
        const { error } = await db.from(table).insert(list.slice(i, i + size));
        if (error) throw error;
      }
    };
    const clearWeek = async () => {
      for (let i = 0; i < sessionIds.length; i += 200) {
        const { error } = await db.from('assignments').delete().in('exam_session_id', sessionIds.slice(i, i + 200));
        if (error) throw error;
      }
      const { error: delReserveErr } = await db.from('period_free_staff').delete().gte('exam_date', startStr).lt('exam_date', endStr);
      if (delReserveErr) throw delReserveErr;
    };

    try {
      await clearWeek();
      await insertAll('assignments', rows);
    } catch (writeError) {
      // Put the week back as it was, so a failure never leaves it with missing supervisors
      try {
        await clearWeek();
        await insertAll('assignments', previousRows);
        await insertAll('period_free_staff', previousReserves);
      } catch (restoreError) {
        console.error('Could not restore the week after a failed save; use the restore point taken before it.', restoreError);
        throw new HttpError('Saving failed and the week could not be put back automatically. Use History to restore the restore point taken just before.', 500);
      }
      throw writeError;
    }

    if (reserves.length > 0) {
      const { error } = await db.from('period_free_staff').insert(
        reserves.map((r) => ({ exam_date: r.exam_date, period: r.period, start_time: r.start_time, staff_id: r.staff_id, role: r.role }))
      );
      if (error) {
        console.error('Failed to insert reserve staff:', error);
      } else {
        const touched = new Set(reserves.map((r) => r.staff_id));
        const { data: allReserves } = await db.from('period_free_staff').select('staff_id').limit(10000);
        const counts = new Map<string, number>();
        (allReserves || []).forEach((r: { staff_id: string }) => counts.set(r.staff_id, (counts.get(r.staff_id) || 0) + 1));
        await Promise.all([...touched].map((id) => db.from('staff').update({ free_staff_score: counts.get(id) || 0 }).eq('id', id)));
      }
    }

    // staff scores: distinct (date, start time) duties of the week, as the standard run stores them
    const sessionById = new Map(data.sessions.map((s) => [s.id, s]));
    const kept = data.existing.filter((a) => !ctx.inScopeSessionIds.has(a.exam_session_id));
    const scoreSlots = new Map<string, Set<string>>();
    for (const a of [...kept, ...rows]) {
      const s = sessionById.get(a.exam_session_id);
      if (!s) continue;
      if (!scoreSlots.has(a.staff_id)) scoreSlots.set(a.staff_id, new Set());
      scoreSlots.get(a.staff_id)!.add(`${s.exam_date}_${s.start_time}`);
    }
    const scoreIds = new Set<string>([...scoreSlots.keys(), ...data.existing.map((a) => a.staff_id)]);
    await Promise.all([...scoreIds].map((id) => db.from('staff').update({ current_score: scoreSlots.get(id)?.size || 0 }).eq('id', id)));

    await logActivity(db, {
      action: 'AUTO_ASSIGN',
      tableName: 'assignments',
      recordId: rows[0].exam_session_id,
      summary: `Dr. Mo Optimization applied: ${rows.length} assignments and ${reserves.length} reserve staff for week of ${label}`,
      userEmail: auth.email,
      userRole: 'Super Admin',
    });

    return NextResponse.json({ success: true, assignmentsSaved: rows.length, reservesSaved: reserves.length });
  } catch (error) {
    return errorResponse(error, 'The optimized timetable could not be saved.');
  }
}
