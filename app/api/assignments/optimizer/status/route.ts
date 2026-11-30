import { NextResponse } from 'next/server';
import { optimizerStatus } from '@/lib/optimizer/runner';
import { requireSuperAdmin } from '@/lib/optimizer/server';

export const dynamic = 'force-dynamic';

// Is Dr. Mo Optimization usable here? (super administrators only; local version only)
export async function GET() {
  const auth = await requireSuperAdmin();
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ success: true, ...(await optimizerStatus()) });
  } catch (error: any) {
    return NextResponse.json({ success: true, supported: true, available: false, reason: error?.message || 'Not available.' });
  }
}
