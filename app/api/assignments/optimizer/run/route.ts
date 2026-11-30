import { NextRequest, NextResponse } from 'next/server';
import { optimizeWeek } from '@/lib/optimizer/run';
import { optimizerMaxSeconds, optimizerStatus, runSolver } from '@/lib/optimizer/runner';
import { errorResponse, loadWeek, requireSuperAdmin } from '@/lib/optimizer/server';

export const dynamic = 'force-dynamic';

let busy = false; // the engine uses every processor core, so one run at a time

/**
 * Dr. Mo Optimization, one academic week: takes the timetable the standard engine produced (the saved one, or a fresh
 * run if nothing is saved), re-decides who fills each place, and answers with a before/after report plus the
 * optimized timetable. NOTHING is saved here; the browser sends the timetable back to /apply if the user accepts it.
 */
export async function POST(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth instanceof NextResponse) return auth;

  const status = await optimizerStatus();
  if (!status.supported || !status.available) {
    return NextResponse.json({ success: false, error: status.reason || 'Dr. Mo Optimization is not available.' }, { status: 400 });
  }
  if (busy) {
    return NextResponse.json({ success: false, error: 'An optimization run is already in progress. Wait for it to finish.' }, { status: 409 });
  }
  busy = true;
  const handle: { kill?: () => void } = {};
  const onAbort = () => handle.kill?.();
  request.signal.addEventListener('abort', onAbort);
  try {
    const body = await request.json();
    const { data, label } = await loadWeek(body);
    if (data.sessions.length === 0) {
      return NextResponse.json({ success: false, error: 'No unlocked exam sessions found for this week.' }, { status: 400 });
    }
    if (data.staff.length === 0) {
      return NextResponse.json({ success: false, error: 'No available staff members found.' }, { status: 400 });
    }
    const limit = Math.min(optimizerMaxSeconds(), Math.max(10, Math.round(Number(body.timeLimitSec) || 60)));
    const out = await optimizeWeek(data, { timeLimitSec: limit, solve: (model) => runSolver(model, handle) });
    return NextResponse.json({ success: true, weekStart: body.weekStart, label, ...out });
  } catch (error) {
    return errorResponse(error, 'The optimization run failed.');
  } finally {
    request.signal.removeEventListener('abort', onAbort);
    busy = false;
  }
}
