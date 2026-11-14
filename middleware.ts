import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const DEFAULT_SUPABASE_URL = 'https://chauqwnfzjskbucoppwb.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_tIiXKR2izJukHfR8YF_XFg_lEFi3aw-';

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();

  try {
    const supabase = createMiddlewareClient(
      { req, res },
      {
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL,
        supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY,
      }
    );

    const {
      data: { session },
    } = await supabase.auth.getSession();

    // app_metadata can only be written with the service role, so it is the
    // trusted source for the role. user_metadata is editable by the signed-in
    // user and is only a fallback for accounts not yet migrated
    // (see supabase/migrations/031_move_roles_to_app_metadata.sql).
    const role: string | undefined =
      session?.user?.app_metadata?.role ?? session?.user?.user_metadata?.role;
    const isStaffAccount = session?.user?.email === 'staff@horus.edu.eg' || role === 'staff';
    const isAdminReportsAccount = role === 'admin_reports';
    const isControlAccount = role === 'control';
    const isHodAccount = role === 'hod';

    // Allow public assets, service worker cleanups, and presence heartbeat to pass directly
    const isPublicAsset = 
      req.nextUrl.pathname.startsWith('/images/') ||
      req.nextUrl.pathname === '/manifest.json' ||
      req.nextUrl.pathname === '/sw.js' ||
      req.nextUrl.pathname.startsWith('/workbox-') ||
      req.nextUrl.pathname.startsWith('/api/presence');

    if (isPublicAsset) {
      return res;
    }

    // If there's no session and the user is trying to access a protected route
    if (!session && !req.nextUrl.pathname.startsWith('/login')) {
      // For API routes, return 401 instead of redirecting to login HTML
      if (req.nextUrl.pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const redirectUrl = req.nextUrl.clone();
      redirectUrl.pathname = '/login';
      return NextResponse.redirect(redirectUrl);
    }

    // If a generic staff or lecturer tries to access non-staff routes, redirect them to the staff portal
    if (session && isStaffAccount && !isHodAccount) {
      if (!req.nextUrl.pathname.startsWith('/staff-portal') && !req.nextUrl.pathname.startsWith('/images/')) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/staff-portal';
        return NextResponse.redirect(redirectUrl);
      }
    }

    // If an HOD tries to access anything other than /hod-portal, lock them into their portal
    if (session && isHodAccount) {
      if (!req.nextUrl.pathname.startsWith('/hod-portal') && !req.nextUrl.pathname.startsWith('/images/')) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/hod-portal';
        return NextResponse.redirect(redirectUrl);
      }
    }

    // If the admin_reports account tries to access anything other than /admin-reports, lock them into their portal
    if (session && isAdminReportsAccount) {
      if (!req.nextUrl.pathname.startsWith('/admin-reports') && !req.nextUrl.pathname.startsWith('/images/')) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/admin-reports';
        return NextResponse.redirect(redirectUrl);
      }
    }

    // If the control account tries to access anything other than /control-portal, lock them into their portal
    if (session && isControlAccount) {
      if (!req.nextUrl.pathname.startsWith('/control-portal') && !req.nextUrl.pathname.startsWith('/images/')) {
        const redirectUrl = req.nextUrl.clone();
        redirectUrl.pathname = '/control-portal';
        return NextResponse.redirect(redirectUrl);
      }
    }

    // If there is a session and the user is on the login page, redirect to their respective home
    if (session && req.nextUrl.pathname.startsWith('/login')) {
      const redirectUrl = req.nextUrl.clone();
      if (isHodAccount) {
        redirectUrl.pathname = '/hod-portal';
      } else if (isStaffAccount) {
        redirectUrl.pathname = '/staff-portal';
      } else if (isAdminReportsAccount) {
        redirectUrl.pathname = '/admin-reports';
      } else if (isControlAccount) {
        redirectUrl.pathname = '/control-portal';
      } else {
        redirectUrl.pathname = '/';
      }
      return NextResponse.redirect(redirectUrl);
    }

    return res;
  } catch (error) {
    console.error('Middleware execution error caught:', error);
    if (!req.nextUrl.pathname.startsWith('/login') && 
        !req.nextUrl.pathname.startsWith('/images/') &&
        req.nextUrl.pathname !== '/manifest.json' &&
        req.nextUrl.pathname !== '/sw.js') {
      if (req.nextUrl.pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Middleware error' }, { status: 500 });
      }
      const redirectUrl = req.nextUrl.clone();
      redirectUrl.pathname = '/login';
      return NextResponse.redirect(redirectUrl);
    }
    return res;
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static files
     */
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|workbox-.*\\.js).*)',
  ],
};
