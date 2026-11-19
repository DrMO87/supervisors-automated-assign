'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Users, DoorOpen, Calendar,
  FileText, Settings, Home, Zap, TrendingUp, LogOut, Menu, X, RefreshCw, PanelLeftOpen,
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { cn } from '@/lib/utils/cn';
import { PRODUCT, TopBar, MobileThemeControl, useShell } from './shell';

const navGroups = [
  {
    label: 'Overview',
    items: [
      { href: '/', label: 'Home', icon: Home },
      { href: '/dashboard', label: 'Schedule', icon: LayoutDashboard },
      { href: '/analytics', label: 'Analytics', icon: TrendingUp },
    ],
  },
  {
    label: 'Data Setup',
    items: [
      { href: '/staff', label: 'Staff', icon: Users },
      { href: '/rooms', label: 'Rooms', icon: DoorOpen },
      { href: '/exams', label: 'Exams', icon: Calendar },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: '/assignments', label: 'Auto-Assign', icon: Zap },
      { href: '/reports', label: 'Reports', icon: FileText },
      { href: '/swaps', label: 'Swaps', icon: RefreshCw },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

/**
 * Session Master series sidebar (same look and sizes as Final Exam Maker and
 * Control Management Studio) plus the series top bar.
 */
export function Navigation() {
  const pathname = usePathname();
  const { isCollapsed, toggleCollapse, isMobileOpen, setIsMobileOpen } = useShell();
  const compact = isCollapsed && !isMobileOpen;
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null)).catch(() => {});
  }, []);

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
      await fetch('/api/auth/signout', { method: 'POST' });
      document.cookie.split(';').forEach((c) => {
        document.cookie = c.replace(/^ +/, '').replace(/=.*/, '=;expires=' + new Date().toUTCString() + ';path=/');
      });
    } catch (e) {
      console.error(e);
    }
    window.location.href = '/login?clear=1';
  };

  const initials = (email ?? 'SM').slice(0, 2).toUpperCase();

  return (
    <>
      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-14 bg-gradient-to-r from-[#0a1f44] to-[#06152f] z-40 flex items-center justify-between px-4 border-b border-white/10 shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <Image src="/images/logo-sm-dark.png" alt="Session Master" width={73} height={40} priority className="h-10 w-auto flex-shrink-0" />
          <span className="text-[10px] text-gold-400 font-bold uppercase tracking-[0.14em] truncate">{PRODUCT}</span>
        </div>
        <button
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          className="text-white p-2 focus:outline-none bg-white/10 rounded-xl"
          aria-label="Toggle navigation menu"
          aria-expanded={isMobileOpen}
        >
          {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 bg-black/70 z-40 backdrop-blur-sm" onClick={() => setIsMobileOpen(false)} />
      )}

      <aside
        className={cn(
          'fixed left-0 top-0 bottom-0 h-screen shadow-sidebar z-50 flex flex-col transition-all duration-300 ease-in-out',
          'bg-gradient-to-b from-[#0a1f44] via-[#07193a] to-[#04112a] border-r border-white/[0.06]',
          isMobileOpen ? 'translate-x-0 w-72' : '-translate-x-full md:translate-x-0',
          !isMobileOpen && (compact ? 'md:w-20' : 'md:w-72')
        )}
      >
        {/* Branding: full Session Master lockup, as in the rest of the series */}
        {compact ? (
          <div className="pt-5 pb-4 flex flex-col items-center border-b border-white/10 gap-3">
            <Link href="/" title={`Session Master — ${PRODUCT}`} className="block w-[38px] h-11 overflow-hidden">
              <Image src="/images/logo-sm-dark.png" alt="Session Master" width={81} height={44} priority className="h-11 w-[81px] max-w-none" />
            </Link>
            <button
              onClick={toggleCollapse}
              className="p-1.5 text-slate-400 hover:text-gold-400 hover:bg-white/10 rounded-lg transition"
              title="Expand sidebar (Ctrl+B)"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="px-6 pt-6 pb-5 border-b border-white/10">
            <Link href="/" className="block" title="Session Master">
              <Image
                src="/images/logo-sm-dark.png"
                alt="Session Master — Academic & Administrative Platform"
                width={232}
                height={126}
                priority
                className="w-[232px] max-w-full h-auto"
              />
            </Link>
            <p className="mt-3 text-[10.5px] font-bold uppercase tracking-[0.16em] text-gold-400">{PRODUCT}</p>
          </div>
        )}

        {/* Navigation groups */}
        <nav className="flex-1 overflow-y-auto no-scrollbar py-4 px-3 space-y-4" aria-label="Main navigation">
          {navGroups.map((group, groupIndex) => (
            <div key={group.label}>
              {compact ? (
                groupIndex > 0 && <div className="mx-4 mb-3 border-t border-white/10" />
              ) : (
                <p className="px-3 mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.13em] text-slate-500">{group.label}</p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setIsMobileOpen(false)}
                      title={compact ? item.label : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'relative group flex items-center gap-3 rounded-xl text-[14px] leading-snug font-semibold transition-colors duration-150',
                        compact ? 'justify-center h-10' : 'px-3.5 py-2',
                        isActive ? 'bg-white/[0.09] text-white' : 'text-slate-300/90 hover:text-white hover:bg-white/[0.05]'
                      )}
                    >
                      {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gold-500" />}
                      <span className="w-6 h-6 flex-shrink-0 flex items-center justify-center">
                        <Icon
                          strokeWidth={1.75}
                          className={cn('w-[18px] h-[18px] transition-colors', isActive ? 'text-gold-400' : 'text-slate-400 group-hover:text-white')}
                        />
                      </span>
                      {!compact && <span className="flex-1 min-w-0 truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom panel */}
        {compact ? (
          <div className="py-4 border-t border-white/10 flex flex-col items-center gap-3">
            <button
              onClick={handleSignOut}
              title={`Sign out · ${email ?? ''}`}
              aria-label="Sign out"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-200 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="px-6 pt-4 pb-4 border-t border-white/10">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 flex-shrink-0 rounded-full bg-gold-500 flex items-center justify-center text-[12px] font-bold text-[#0a1f44] uppercase">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold text-white truncate">Signed in</span>
                <span className="block text-[11px] text-slate-400 truncate" title={email ?? undefined}>{email}</span>
              </div>
              <button
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="w-9 h-9 flex-shrink-0 rounded-full bg-white/[0.06] hover:bg-white/[0.14] flex items-center justify-center text-slate-300 hover:text-white transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-white/10">
              <span className="block text-[10px] text-slate-500">Designed &amp; Executed by</span>
              <span className="block text-[11px] font-bold text-gold-500">Prof. Mahmoud Elkhoudary</span>
            </div>
          </div>
        )}
      </aside>

      <TopBar />
      <MobileThemeControl />
    </>
  );
}
