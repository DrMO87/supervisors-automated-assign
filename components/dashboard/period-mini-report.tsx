'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { PeriodReport } from '@/lib/optimizer/period-report';

// A small report under every period header: how many people each kind of place needs, how many people of each kind
// exist, and, when a place is short, why. "Available that day" means not off; "usable after the rules" also means not
// already used, not at a limit and not blocked by a rule.

const reasonsText = (rows: Array<{ label: string; count: number }>) =>
  rows.length === 0 ? '' : rows.map((r) => `${r.count} ${r.label}`).join('; ');

export function PeriodMiniReport({ report: r }: { report: PeriodReport }) {
  const shortTotal = r.short.head + r.short.assist + r.short.cs;

  const columns = [
    {
      key: 'es', title: 'Exam Supervisor', sub: 'Exam Supervisor only',
      need: r.need.head as number | null, placed: String(r.placed.es), pool: r.poolDay.es, usable: String(r.usable.es), short: r.short.head,
    },
    {
      key: 'inv', title: 'Invigilator', sub: 'Invigilator only',
      need: r.need.assist as number | null, placed: String(r.placed.inv), pool: r.poolDay.inv, usable: String(r.usable.inv), short: r.short.assist,
    },
    {
      key: 'both', title: 'Invigilator / Exam Supervisor', sub: 'either role',
      need: null, placed: `${r.placed.both}${r.placed.both > 0 ? ` (${r.bothAs.head} ES · ${r.bothAs.assist} Inv)` : ''}`,
      pool: r.poolDay.both, usable: `${r.usable.both}${r.bothOnlyAsInvigilator > 0 ? ` (${r.bothOnlyAsInvigilator} only as Inv)` : ''}`, short: 0,
    },
    {
      key: 'cs', title: 'Committees Supervisor', sub: 'room blocks',
      need: r.need.cs as number | null, placed: String(r.placed.cs), pool: r.poolDay.cs, usable: String(r.usable.cs), short: r.short.cs,
    },
  ];

  const rows: Array<{ label: string; hint: string; cell: (c: (typeof columns)[number]) => React.ReactNode }> = [
    { label: 'Needed', hint: 'Places the rooms of this period need, by role', cell: (c) => (c.need === null ? <span className="text-gray-300">—</span> : <strong>{c.need}</strong>) },
    { label: 'Placed', hint: 'People of this kind already placed in this period', cell: (c) => c.placed },
    { label: 'Available that day', hint: 'People of this kind who are not off on this day', cell: (c) => c.pool },
    { label: 'Usable after the rules', hint: 'Of those, people not already used in this period and not blocked by a limit or a rule', cell: (c) => <span className={c.usable.startsWith('0') ? 'text-red-600 font-semibold' : ''}>{c.usable}</span> },
  ];

  // exam supervisor places are filled by "Exam Supervisor" and "Both"; invigilator places by "Invigilator" and "Both"
  const headUsable = r.usable.es + r.usable.both - r.bothOnlyAsInvigilator;
  const assistUsable = r.usable.inv + r.usable.both;

  return (
    <div className="px-4 sm:px-5 py-2 bg-white border-t border-gray-100 text-[11px] text-gray-700">
      <div className="overflow-x-auto">
        <div className="min-w-[34rem] grid grid-cols-[8.5rem_repeat(4,minmax(0,1fr))] gap-x-3 gap-y-0.5 items-baseline">
          <span />
          {columns.map((c) => (
            <span key={c.key} className="text-[10px] font-bold uppercase tracking-wide text-gray-500 leading-tight" title={c.sub}>{c.title}</span>
          ))}
          {rows.map((row) => (
            <div key={row.label} className="contents" title={row.hint}>
              <span className="text-gray-500">{row.label}</span>
              {columns.map((c) => <span key={c.key} className="tabular-nums">{row.cell(c)}</span>)}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        {shortTotal === 0 ? (
          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5" /> Every place is filled</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-red-700 font-bold"><AlertTriangle className="w-3.5 h-3.5" /> Short: {[
            r.short.head > 0 && `${r.short.head} Exam Supervisor`,
            r.short.assist > 0 && `${r.short.assist} Invigilator`,
            r.short.cs > 0 && `${r.short.cs} Committees block${r.short.cs > 1 ? 's' : ''}`,
          ].filter(Boolean).join(' · ')}</span>
        )}
        <span className="text-gray-500">Reserves: <strong>{r.reserves}</strong>{shortTotal > 0 && r.reserves === 0 ? ' (none can be spared)' : ''}</span>
        <span className="text-gray-400">Exam Supervisor places are filled by Exam Supervisor + Both; Invigilator places by Invigilator + Both.</span>
      </div>

      {shortTotal > 0 && (
        <ul className="mt-1 space-y-0.5 text-gray-700 list-disc pl-5">
          {r.short.head > 0 && (
            <li>
              <strong>Exam Supervisor places:</strong> {r.poolDay.es + r.poolDay.both} people with the role are available that day, {r.placed.es + r.bothAs.head} are placed here,{' '}
              <strong className={headUsable > 0 ? 'text-amber-700' : 'text-red-700'}>{Math.max(0, headUsable)} can still be used</strong>
              {headUsable > 0 ? ' (they can be assigned, or run Dr. Mo Optimization).' : '.'}
              {reasonsText(r.headWhy) && <> Not usable: {reasonsText(r.headWhy)}.</>}
            </li>
          )}
          {r.short.assist > 0 && (
            <li>
              <strong>Invigilator places:</strong> {r.poolDay.inv + r.poolDay.both} people with the role are available that day, {r.placed.inv + r.bothAs.assist} are placed here,{' '}
              <strong className={assistUsable > 0 ? 'text-amber-700' : 'text-red-700'}>{assistUsable} can still be used</strong>
              {assistUsable > 0 ? '.' : '.'}
              {reasonsText(r.assistWhy) && <> Not usable: {reasonsText(r.assistWhy)}.</>}
            </li>
          )}
          {r.short.cs > 0 && (
            <li>
              <strong>Committees blocks:</strong> {r.poolDay.cs} available that day, {r.placed.cs} placed, {r.usable.cs} can still be used.
              {reasonsText(r.csWhy) && <> Not usable: {reasonsText(r.csWhy)}.</>}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
