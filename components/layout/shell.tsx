'use client';

/**
 * Session Master series shell — the same measurements and behaviour as Final Exam Maker,
 * Control Management Studio and Team Evaluator:
 *   sidebar 288px (80px collapsed, Ctrl+B), logo lockup 232px + product name in gold,
 *   top bar 64px navy with the product pill, zoom, Day / Night / Auto and a status pill.
 * The sidebar width is published as the CSS variable --sm-sidebar-w so page wrappers
 * can offset their content with `md:ml-[var(--sm-sidebar-w,288px)]`.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Sun, Moon, Laptop, ZoomIn, ZoomOut, RotateCcw, PanelLeftClose, PanelLeftOpen, Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { usePresence } from '@/lib/hooks/use-presence';

export const PRODUCT = 'Supervisors Automated Assign';

type ThemeMode = 'light' | 'dark' | 'auto';

interface ShellState {
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  zoom: number;
  setZoom: (z: number) => void;
  isCollapsed: boolean;
  toggleCollapse: () => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (v: boolean) => void;
}

const ShellContext = createContext<ShellState | null>(null);

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell must be used inside <ShellProvider>');
  return ctx;
}

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [zoom, setZoomState] = useState(100);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // Restore saved preferences
  useEffect(() => {
    const t = localStorage.getItem('saa_theme_mode') as ThemeMode | null;
    if (t === 'light' || t === 'dark' || t === 'auto') setThemeState(t);
    const z = parseInt(localStorage.getItem('saa_app_zoom') || '', 10);
    if (z >= 70 && z <= 150) setZoomState(z);
    setIsCollapsed(localStorage.getItem('saa_sidebar_collapsed') === 'true');
  }, []);

  // Theme → <html class="dark|light">
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && !!media?.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.classList.toggle('light', !dark);
    };
    apply();
    localStorage.setItem('saa_theme_mode', theme);
    if (theme === 'auto' && media?.addEventListener) {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
  }, [theme]);

  // Zoom scales rem-based sizes, as in the other apps
  useEffect(() => {
    document.documentElement.style.fontSize = `${16 * (zoom / 100)}px`;
    localStorage.setItem('saa_app_zoom', String(zoom));
  }, [zoom]);

  // Sidebar width for the page wrappers
  useEffect(() => {
    document.documentElement.style.setProperty('--sm-sidebar-w', isCollapsed ? '80px' : '288px');
    localStorage.setItem('saa_sidebar_collapsed', String(isCollapsed));
  }, [isCollapsed]);

  const toggleCollapse = useCallback(() => setIsCollapsed((c) => !c), []);

  // Ctrl+B / Cmd+B toggles the sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapse();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleCollapse]);

  return (
    <ShellContext.Provider
      value={{
        theme, setTheme: setThemeState,
        zoom, setZoom: (z) => setZoomState(Math.min(150, Math.max(70, z))),
        isCollapsed, toggleCollapse,
        isMobileOpen, setIsMobileOpen,
      }}
    >
      {children}
    </ShellContext.Provider>
  );
}

/* ───────────────────────── Top bar ───────────────────────── */

function ThemeSwitcher() {
  const { theme, setTheme } = useShell();
  const opt = (mode: ThemeMode, Icon: typeof Sun, title: string, activeCls: string) => (
    <button
      onClick={() => setTheme(mode)}
      className={cn('p-1.5 rounded-lg transition', theme === mode ? activeCls : 'text-white/60 hover:text-white')}
      title={title}
      aria-label={title}
      aria-pressed={theme === mode}
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
  return (
    <div className="flex items-center gap-1 p-1 bg-white/10 rounded-xl border border-white/10">
      {opt('light', Sun, 'Day Mode (Light)', 'bg-gold-500 text-slate-950 shadow-sm')}
      {opt('dark', Moon, 'Night Mode (Royal Navy)', 'bg-[#002147] text-gold-400 shadow-sm border border-gold-500/30')}
      {opt('auto', Laptop, 'Auto (System Theme)', 'bg-white/20 text-white shadow-sm')}
    </div>
  );
}

function ZoomController() {
  const { zoom, setZoom } = useShell();
  return (
    <div className="hidden sm:flex items-center gap-1 px-2 py-1 bg-white/10 rounded-xl border border-white/10 text-xs font-mono">
      <button onClick={() => setZoom(zoom - 10)} className="p-1 text-white/60 hover:text-white rounded" title="Zoom Out" aria-label="Zoom out">
        <ZoomOut className="w-3.5 h-3.5" />
      </button>
      <span className="min-w-[40px] text-center font-bold text-white/90">{zoom}%</span>
      <button onClick={() => setZoom(zoom + 10)} className="p-1 text-white/60 hover:text-white rounded" title="Zoom In" aria-label="Zoom in">
        <ZoomIn className="w-3.5 h-3.5" />
      </button>
      {zoom !== 100 && (
        <button onClick={() => setZoom(100)} className="p-1 ml-0.5 text-gold-400 hover:text-gold-300" title="Reset Zoom" aria-label="Reset zoom">
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

function OnlinePill() {
  const { onlineCount, setIsModalOpen } = usePresence();
  return (
    <button
      onClick={() => setIsModalOpen(true)}
      className="inline-flex flex-shrink-0 items-center gap-2 h-9 px-3 sm:px-4 rounded-full text-[13px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/25 transition"
      title="View who is online"
    >
      <span className="w-2 h-2 rounded-full bg-emerald-400" />
      <span className="hidden sm:inline">{onlineCount} online</span>
    </button>
  );
}

/** Fixed 64px navy bar to the right of the sidebar (desktop only). */
export function TopBar() {
  const { isCollapsed, toggleCollapse } = useShell();
  return (
    <header
      className="hidden md:flex fixed top-0 right-0 h-16 z-30 px-4 sm:px-8 items-center justify-between gap-3 border-b border-white/10 shadow-[0_4px_20px_rgba(4,17,42,0.25)] bg-gradient-to-r from-[#0a1f44] via-[#0c2558] to-[#1a2e9e] transition-[left] duration-300 ease-in-out"
      style={{ left: 'var(--sm-sidebar-w, 288px)' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={toggleCollapse}
          className="inline-flex flex-shrink-0 items-center justify-center w-9 h-9 rounded-full text-white/70 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 transition"
          title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          aria-label="Toggle sidebar"
        >
          {isCollapsed ? <PanelLeftOpen className="w-4 h-4 text-gold-400" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <span className="hidden lg:inline-flex flex-shrink-0 items-center gap-2 h-9 px-4 rounded-full border border-white/15 bg-white/[0.06] text-[13px] font-semibold text-white">
          <Zap strokeWidth={2} className="w-4 h-4 flex-shrink-0 text-gold-400" />
          <span className="whitespace-nowrap">{PRODUCT}</span>
        </span>
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 sm:gap-3">
        <ZoomController />
        <ThemeSwitcher />
        <OnlinePill />
      </div>
    </header>
  );
}

/** Theme control for phones (the top bar is desktop-only). */
export function MobileThemeControl() {
  return (
    <div className="md:hidden fixed bottom-4 right-4 z-30 bg-[#0a1f44] rounded-xl shadow-lg">
      <ThemeSwitcher />
    </div>
  );
}
