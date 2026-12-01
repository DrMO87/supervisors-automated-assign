'use client';

import { useState, useEffect, useMemo } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Navigation } from '@/components/layout/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase/client';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, LabelList } from 'recharts';
import { Loader2, Calendar, Download, X } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { LOGO_DTU_BASE64, LOGO_PHARMACY_BASE64, LOGO_HUE_BASE64, LOGO_SESSION_MASTER_BASE64 } from '@/lib/utils/logo-base64';
import type { ExamSession, PeriodFreeStaff, Room, Staff } from '@/types/database.types';
import { enrichStaffWithAllowedBuildings } from '@/lib/utils/staff-medical-buildings';
import { useExamPeriod } from '@/lib/hooks/exam-period-context';
import { buildLiveConfig } from '@/lib/optimizer/live-config';
import { buildScheduleAnalytics, type WeekAnalytics } from '@/lib/analytics/schedule-analytics';
import type { PeriodReport } from '@/lib/optimizer/period-report';

// ── Look: an operations report, in the app's own colours (HUE navy), flat, ruled, numbers first ──────────────
// One accent only: the shortage colour. Everything else is ink on paper. Variables adapt to Day/Night mode.
const STYLE = `
.an { --paper:#f9fafb; --ink:#0d1b36; --muted:#52627d; --rule:#d9e0ea; --wash:#eef2f8; --need:#002147; --avail:#b7c4dc; --short:#b42318; --ok:#17663f; color:var(--ink); font-variant-numeric:tabular-nums; }
html.dark .an { --paper:#06122a; --ink:#e8edf7; --muted:#9aa9c2; --rule:rgba(255,255,255,.13); --wash:#0d1d3a; --need:#9db9ee; --avail:#2f4577; --short:#ff8f80; --ok:#72d3a4; }
.an ::selection { background:var(--need); color:var(--paper); }
.an :focus-visible { outline:2px solid var(--need); outline-offset:2px; border-radius:2px; }
.an h2, .an h3 { font-family:var(--font-outfit),system-ui,sans-serif; letter-spacing:-0.01em; }
.an-scroll { scrollbar-width:thin; scrollbar-color:var(--avail) transparent; }
.an-scroll::-webkit-scrollbar { height:8px; width:8px; }
.an-scroll::-webkit-scrollbar-thumb { background:var(--avail); border-radius:4px; }
.an-section { padding-top:2.5rem; }
.an-head { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:1rem; border-bottom:1px solid var(--rule); padding-bottom:.55rem; margin-bottom:1rem; }
.an-head h2 { font-size:1.0625rem; font-weight:600; margin:0; }
.an-head span { font-size:.8125rem; color:var(--muted); }
.an-cap { color:var(--muted); font-size:.8125rem; line-height:1.55; max-width:70ch; margin:.6rem 0 0; }
.an-lead { font-family:var(--font-outfit),system-ui,sans-serif; font-size:1.375rem; line-height:1.35; font-weight:500; letter-spacing:-0.015em; max-width:36ch; margin:0; text-wrap:balance; }
.an-figs { display:grid; grid-template-columns:repeat(2,1fr); gap:1px; background:var(--rule); border:1px solid var(--rule); margin-top:1.5rem; }
.an-fig { background:var(--paper); padding:.8rem 1rem; }
@media (min-width:640px) { .an-figs { grid-template-columns:repeat(3,1fr); } }
.an-nowrap th, .an-nowrap td { white-space:nowrap; }
.an-fig dt { font-size:.75rem; color:var(--muted); margin:0; }
.an-fig dd { margin:.15rem 0 0; font-family:var(--font-outfit),system-ui,sans-serif; font-size:1.5rem; font-weight:600; line-height:1.15; }
.an-fig small { display:block; margin-top:.2rem; font-size:.75rem; color:var(--muted); font-weight:400; font-family:var(--font-inter),system-ui,sans-serif; }
.an-bad { color:var(--short); }
.an-table { width:100%; border-collapse:collapse; font-size:.8125rem; }
.an-table th { position:sticky; top:0; background:var(--paper); text-align:left; font-weight:600; font-size:.75rem; color:var(--muted); padding:.5rem .75rem; border-bottom:1px solid var(--ink); white-space:nowrap; }
.an-table td { padding:.5rem .75rem; border-bottom:1px solid var(--rule); vertical-align:top; }
.an-table tbody tr:hover td { background:var(--wash); }
.an-table .num { text-align:right; }
.an-short { color:var(--short); font-weight:700; }
.an-tabs { display:flex; gap:1.75rem; border-bottom:1px solid var(--rule); }
.an-tab { background:none; border:0; padding:.7rem 0; margin-bottom:-1px; font-size:.9375rem; font-weight:500; color:var(--muted); border-bottom:2px solid transparent; cursor:pointer; transition:color .15s, border-color .15s; }
.an-tab:hover { color:var(--ink); }
.an-tab[aria-selected="true"] { color:var(--ink); border-bottom-color:var(--ink); font-weight:600; }
.an-list { margin:0; padding:0; list-style:none; }
.an-list li { padding:.55rem 0; border-bottom:1px solid var(--rule); font-size:.875rem; line-height:1.5; max-width:78ch; }
.an-track { position:relative; height:10px; background:var(--wash); }
.an-details > summary { cursor:pointer; font-size:.8125rem; color:var(--muted); padding:.5rem 0; }
.an-details > summary:hover { color:var(--ink); }
@media (prefers-reduced-motion: reduce) { .an-tab { transition:none; } }
`;

const CAT = ['#002147', '#9a6700', '#0f766e', '#9a3412'];
const catColor = (i: number) => CAT[i % CAT.length];
const AXIS = { fontSize: 11, fill: 'var(--muted)' } as const;
const fmtDay = (d: string) => d.slice(5);
const weekTitle = (w: string) => `Week of ${new Date(`${w}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const ChartTip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--paper)', border: '1px solid var(--rule)', borderRadius: 4, padding: '8px 10px', fontSize: 12, boxShadow: '0 4px 12px rgba(0,0,0,.08)' }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--muted)' }}>{p.name}</span><strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
};

/** Hatched bars: a shortage is readable without relying on the colour */
const ShortageDefs = () => (
  <defs>
    <pattern id="shortage" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="var(--short)" />
      <rect width="2.5" height="6" fill="var(--paper)" fillOpacity="0.6" />
    </pattern>
  </defs>
);

function Section({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  const id = `an-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <section className="an-section" aria-labelledby={id}>
      <div className="an-head"><h2 id={id}>{title}</h2>{aside && <span>{aside}</span>}</div>
      {children}
    </section>
  );
}

/** What opens when a number or bar is clicked: the records that were counted into it */
interface Detail { title: string; note?: string; columns: string[]; rows: Array<Array<string | number>>; numeric?: number[] }

function Fig({ label, value, sub, bad, onClick }: { label: string; value: string | number; sub?: string; bad?: boolean; onClick?: () => void }) {
  const shown = typeof value === 'number' ? value.toLocaleString() : value;
  return (
    <div className="an-fig">
      <dt>{label}</dt>
      <dd className={bad ? 'an-bad' : undefined}>
        {onClick ? (
          <button type="button" onClick={onClick} title="Show what is counted" style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 4 }}>{shown}</button>
        ) : shown}
        {sub && <small>{sub}</small>}
      </dd>
    </div>
  );
}

/** One row of the workload strip: the range of shifts, with the allowed band above the fewest */
function RangeRow({ label, min, max, mean, axisMax, cap, onClick }: { label: string; min: number; max: number; mean: number; axisMax: number; cap: number; onClick?: () => void }) {
  const pct = (v: number) => `${(v / axisMax) * 100}%`;
  const allowedTo = Math.min(max, min + cap);
  const over = max > min + cap;
  return (
    <div onClick={onClick} style={{ display: 'grid', gridTemplateColumns: '12rem 1fr 4.5rem', alignItems: 'center', gap: 12, padding: '7px 0', borderBottom: '1px solid var(--rule)', fontSize: 13, cursor: onClick ? 'pointer' : undefined }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={label}>{label}</span>
      <div className="an-track" role="img" aria-label={`${label}: from ${min} to ${max} shifts, average ${mean}`}>
        <div style={{ position: 'absolute', left: pct(min), width: `calc(${pct(allowedTo)} - ${pct(min)})`, top: 0, bottom: 0, background: 'var(--need)' }} />
        {over && <div style={{ position: 'absolute', left: pct(allowedTo), width: `calc(${pct(max)} - ${pct(allowedTo)})`, top: 0, bottom: 0, background: 'repeating-linear-gradient(45deg, var(--short) 0 3px, var(--paper) 3px 5px)' }} />}
        <div style={{ position: 'absolute', left: pct(mean), top: -3, bottom: -3, width: 2, background: 'var(--ink)' }} />
      </div>
      <span style={{ textAlign: 'right' }} className={over ? 'an-short' : undefined}>{min}–{max}</span>
    </div>
  );
}

export default function AnalyticsPage() {
  const { activePeriod } = useExamPeriod();
  const [raw, setRaw] = useState<{
    staff: Staff[]; exams: ExamSession[]; rooms: Room[]; assignments: any[]; reserves: PeriodFreeStaff[]; settings: any[];
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [employmentFilter, setEmploymentFilter] = useState<'All' | 'Full-time' | 'Part-time'>('All');
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'pre' | 'post'>('post');
  const [selectedDetail, setSelectedDetail] = useState<Detail | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const handleExportPDF = async () => {
    setIsExporting(true);
    setTimeout(async () => {
      const element = document.getElementById('analytics-report-container');
      if (!element) { setIsExporting(false); return; }
      try {
        const canvas = await html2canvas(element, { scale: 2, useCORS: true });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        let heightLeft = pdfHeight;
        let position = 0;
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pdf.internal.pageSize.getHeight();
        while (heightLeft >= 0) {
          position = heightLeft - pdfHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
          heightLeft -= pdf.internal.pageSize.getHeight();
        }
        pdf.save(`Analytics_Report_${activeTab}_${weekFilter}.pdf`);
      } catch {
        alert('Failed to generate PDF report.');
      } finally { setIsExporting(false); }
    }, 500);
  };

  useEffect(() => {
    async function loadData() {
      if (!isSupabaseConfigured()) { setIsLoading(false); return; }
      try {
        const [staffRes, examsRes, roomsRes, assignmentsRes, reservesRes, settingsRes] = await Promise.all([
          supabase.from('staff').select('*').limit(10000),
          supabase.from('exam_sessions').select('*').order('exam_date').limit(10000),
          supabase.from('rooms').select('*').limit(10000),
          supabase.from('assignments').select('id, exam_session_id, staff_id, role').limit(10000),
          supabase.from('period_free_staff').select('*').limit(10000),
          supabase.from('system_settings').select('*').not('setting_key', 'like', 'backup_%').limit(10000),
        ]);
        const settings = settingsRes.data || [];
        const buildings = (settings.find((s: any) => s.setting_key === 'staff_allowed_buildings')?.setting_value as Record<string, string[]>) || {};
        setRaw({
          staff: enrichStaffWithAllowedBuildings((staffRes.data || []) as Staff[], buildings),
          exams: (examsRes.data || []) as ExamSession[],
          rooms: (roomsRes.data || []) as Room[],
          assignments: assignmentsRes.data || [],
          reserves: (reservesRes.data || []) as PeriodFreeStaff[],
          settings,
        });
      } catch (err) { console.error('Failed to load analytics data:', err); }
      finally { setIsLoading(false); }
    }
    loadData();
  }, []);

  // Only the exam period being worked on, so old periods do not pollute the numbers
  const weeks = useMemo<WeekAnalytics[]>(() => {
    if (!raw) return [];
    const inPeriod = (d: string) => !activePeriod || (d.slice(0, 10) >= activePeriod.start_date && d.slice(0, 10) <= activePeriod.end_date);
    const sessions = raw.exams.filter((e) => e.exam_date && inPeriod(e.exam_date));
    try {
      return buildScheduleAnalytics({
        sessions, staff: raw.staff, rooms: raw.rooms, assignments: raw.assignments, reserves: raw.reserves,
        config: buildLiveConfig(raw.settings, activePeriod),
      });
    } catch (e) {
      console.error('Analytics failed', e);
      return [];
    }
  }, [raw, activePeriod]);

  const selected = useMemo(() => (weekFilter === 'all' ? weeks : weeks.filter((w) => w.weekStart === weekFilter)), [weeks, weekFilter]);
  const cap = (raw?.settings.find((s: any) => s.setting_key === 'scheduling_constraints')?.setting_value as any)?.max_score_delta_from_average ?? 3;

  const view = useMemo(() => {
    const periods = selected.flatMap((w) => w.periods);
    const sum = (pick: (w: WeekAnalytics) => number) => selected.reduce((n, w) => n + pick(w), 0);
    const need = { head: sum((w) => w.need.head), assist: sum((w) => w.need.assist), cs: sum((w) => w.need.cs) };
    const short = { head: sum((w) => w.short.head), assist: sum((w) => w.short.assist), cs: sum((w) => w.short.cs) };
    const needTotal = need.head + need.assist + need.cs;
    const shortTotal = short.head + short.assist + short.cs;
    const label = (p: { date: string; period: number }) => `${fmtDay(p.date)} P${p.period}`;

    const capacity = periods.map((p) => ({
      label: label(p),
      needHead: p.need.head, availHead: p.poolDay.es + p.poolDay.both,
      needAssist: p.need.assist, availAssist: p.poolDay.inv + p.poolDay.both,
      needCs: p.need.cs, availCs: p.poolDay.cs,
    }));

    const maxP = periods.reduce((m, p) => Math.max(m, p.period), 0);
    const byDay = new Map<string, any>();
    for (const p of periods) {
      if (!byDay.has(p.date)) byDay.set(p.date, { date: p.date });
      byDay.get(p.date)[`P${p.period}`] = p.rooms;
    }
    const density = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));

    const pressure = selected.flatMap((w) => w.pressure).sort((a, b) => (b.needed - b.available) - (a.needed - a.available));

    const usage = new Map<string, number>();
    selected.forEach((w) => w.roomUsage.forEach((r) => usage.set(r.name, (usage.get(r.name) || 0) + r.count)));
    const roomUsage = [...usage.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 15);

    const cohortRows = selected.flatMap((w) =>
      w.metrics.cohorts.map((c) => ({ week: w.weekStart, cohort: c.cohort, count: c.count, min: c.min, max: c.max, mean: c.mean, spread: c.spread }))
    ).sort((a, b) => a.cohort.localeCompare(b.cohort) || a.week.localeCompare(b.week));

    const people = selected.flatMap((w) => w.people.map((p) => ({ ...p, week: w.weekStart })))
      .filter((p) => employmentFilter === 'All' || p.employment === employmentFilter);
    const cohortNames = [...new Set(people.map((p) => p.cohort))];
    const daysFor = (list: typeof people) => {
      const dist = new Map<number, typeof list>();
      for (const p of list) dist.set(p.days, [...(dist.get(p.days) || []), p]);
      return [...dist.entries()].map(([days, who]) => ({ days, count: who.length, who })).sort((a, b) => a.days - b.days);
    };
    const daysGroups = [
      { label: 'Normal full days', data: daysFor(people.filter((p) => !p.partial)) },
      { label: 'Partial attendance (part-time, off days, specific off dates, overload)', data: daysFor(people.filter((p) => p.partial)) },
    ].filter((g) => g.data.length > 0);
    const overDays = people.filter((p) => p.days > p.maxDays).length;
    // one row per person: shifts are added up over the selected weeks (people has one row per person per week)
    const totals = new Map<string, { id: string; name: string; cohort: string; shifts: number }>();
    for (const p of people) {
      const t = totals.get(p.id) || { id: p.id, name: p.name, cohort: p.cohort, shifts: 0 };
      t.shifts += p.shifts;
      totals.set(p.id, t);
    }
    const loadLists = cohortNames.map((name) => {
      const list = [...totals.values()].filter((p) => p.cohort === name).sort((a, b) => b.shifts - a.shifts || a.name.localeCompare(b.name));
      const most = list.slice(0, 5);
      const shown = new Set(most.map((p) => p.id));
      // fewest first, and nobody who is already listed under the most
      const least = [...list].reverse().filter((p) => !shown.has(p.id)).slice(0, 5);
      return { name, most, least };
    });
    const axisMax = Math.max(4, ...cohortRows.map((c) => c.max)) + 1;

    const defects = periods.filter((p) => p.short.head + p.short.assist + p.short.cs > 0);
    const sumM = (pick: (w: WeekAnalytics) => number) => selected.reduce((n, w) => n + pick(w), 0);
    const worstGap = selected.reduce((m, w) => Math.max(m, w.metrics.largestSpread), 0);

    const noteBefore: string[] = [];
    capacity.filter((c) => c.needHead > c.availHead).forEach((c) => noteBefore.push(`${c.label}: ${c.needHead} rooms each need an Exam Supervisor, but only ${c.availHead} people with that role are available that day.`));
    capacity.filter((c) => c.needAssist > c.availAssist).forEach((c) => noteBefore.push(`${c.label}: ${c.needAssist} Invigilator places, but only ${c.availAssist} people with that role are available that day.`));
    capacity.filter((c) => c.needCs > c.availCs).forEach((c) => noteBefore.push(`${c.label}: ${c.needCs} Committees blocks, but only ${c.availCs} Committees Supervisors are available that day.`));
    const squeezed = pressure.filter((p) => p.needed > p.available);
    squeezed.slice(0, 8).forEach((p) =>
      noteBefore.push(`${fmtDay(p.date)} P${p.fromPeriod} to P${p.toPeriod} run back to back (15 minutes or less), so they need different Exam Supervisors: ${p.needed} needed, ${p.available} available. Only people with both roles can supervise in one period and invigilate in the next.`));

    const noteAfter: string[] = [];
    if (defects.length > 0) noteAfter.push(`${plural(shortTotal, 'place')} stay empty in ${plural(defects.length, 'period')}. Roles are never bent, so the cause and the fix are in the table above.`);
    cohortRows.filter((c) => c.spread > cap).forEach((c) => noteAfter.push(`${c.cohort}${selected.length > 1 ? ` (${weekTitle(c.week)})` : ''}: the gap is ${c.spread}, above the cap of ${cap} (${c.min} to ${c.max} shifts).`));
    if (sumM((w) => w.metrics.hardViolations) > 0) noteAfter.push(`${plural(sumM((w) => w.metrics.hardViolations), 'rule issue')}: see the Rule Issues counter on the schedule screen.`);

    return {
      periods, need, short, needTotal, shortTotal, capacity, density, maxP, pressure, squeezed, roomUsage, cohortRows, people, cohortNames,
      daysGroups, overDays, loadLists, axisMax, defects, worstGap, noteBefore, noteAfter,
      sessions: sum((w) => w.sessions), roomSlots: sum((w) => w.roomSlots), days: sum((w) => w.days),
      staffByRole: selected[0]?.staffByRole || { es: 0, inv: 0, both: 0, cs: 0 },
      hard: sumM((w) => w.metrics.hardViolations),
      running: { people: sumM((w) => w.metrics.runningPeople), moves: sumM((w) => w.metrics.crossBuildingMoves) },
      acting: sumM((w) => w.metrics.actingPlacements),
      hasAssignments: selected.some((w) => w.hasAssignments),
    };
  }, [selected, employmentFilter, cap]);

  const handleRoomClick = (payload: any) => {
    if (!payload || !raw) return;
    const roomIds = new Set(raw.rooms.filter((r) => r.room_name === payload.name).map((r) => r.id));
    const rows = raw.exams
      .filter((e) => roomIds.has(e.room_id) && selected.some((w) => w.periods.some((p) => p.date === e.exam_date.slice(0, 10))))
      .map((e) => [e.subject_name, e.exam_date, e.start_time, e.student_count]);
    setSelectedDetail({ title: `Room usage: ${payload.name}`, columns: ['Exam', 'Date', 'Time', 'Students'], rows, numeric: [3] });
  };

  const periodRows = (list: PeriodReport[]) => list.map((p) => [
    `${fmtDay(p.date)} · P${p.period}`, p.rooms, p.need.head + p.need.assist + p.need.cs, p.short.head + p.short.assist + p.short.cs,
    `${p.short.head} / ${p.short.assist} / ${p.short.cs}`,
  ]);
  const showPeriods = (title: string, list: PeriodReport[], note?: string) =>
    setSelectedDetail({ title, note: note ?? 'Short = Exam Supervisor / Invigilator / Committees.', columns: ['Period', 'Rooms', 'Places', 'Empty', 'Short'], rows: periodRows(list), numeric: [1, 2, 3] });
  const showPeriod = (p?: PeriodReport) => {
    if (!p) return;
    const why = (l: Array<{ label: string; count: number }>) => l.map((x) => `${x.count} ${x.label}`).join('; ') || '–';
    setSelectedDetail({
      title: `${fmtDay(p.date)} · Period ${p.period}`,
      note: `${plural(p.rooms, 'room')}, ${plural(p.reserves, 'reserve')}. Not usable: Exam Supervisor — ${why(p.headWhy)}. Invigilator — ${why(p.assistWhy)}. Committees — ${why(p.csWhy)}.`,
      columns: ['', 'Exam Supervisor', 'Invigilator', 'Committees'],
      rows: [
        ['Places needed', p.need.head, p.need.assist, p.need.cs],
        ['Still empty', p.short.head, p.short.assist, p.short.cs],
        ['Available that day', p.poolDay.es + p.poolDay.both, p.poolDay.inv + p.poolDay.both, p.poolDay.cs],
        ['Usable in this period', p.usable.es + p.usable.both, p.usable.inv + p.usable.both, p.usable.cs],
      ],
      numeric: [1, 2, 3],
    });
  };
  const periodByLabel = (label: string) => view.periods.find((p) => `${fmtDay(p.date)} P${p.period}` === label);
  const showPeople = (title: string, list: Array<{ name: string; role: string; employment: string; partialWhy: string; shifts: number; days: number; maxDays: number; week: string }>, note?: string) =>
    setSelectedDetail({
      title, note,
      columns: ['Name', 'Role', 'Employment', 'Partial because', 'Shifts', 'Days', 'Week limit'],
      rows: [...list].sort((a, b) => b.shifts - a.shifts || a.name.localeCompare(b.name))
        .map((p) => [p.name, p.role, p.employment, p.partialWhy || '–', p.shifts, p.days, p.maxDays]),
      numeric: [4, 5, 6],
    });
  const showTexts = (title: string, texts: string[]) =>
    setSelectedDetail({ title, columns: ['Detail'], rows: texts.map((t) => [t]) });

  if (isLoading) return (
    <div className="flex bg-surface-100 min-h-screen">
      <div className="flex-1 sm-content md:ml-[var(--sm-sidebar-w,288px)] flex items-center justify-center pt-14 md:pt-16">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
          <p className="text-sm text-gray-500">Loading analytics data…</p>
        </div>
      </div>
    </div>
  );
  if (!raw) return null;

  const filled = view.needTotal - view.shortTotal;
  const filledPct = view.needTotal > 0 ? Math.round((filled / view.needTotal) * 100) : 0;
  const complete = view.shortTotal === 0 && view.hard === 0;
  const scopeText = weekFilter === 'all' ? (weeks.length > 1 ? `${weeks.length} weeks` : weeks[0] ? weekTitle(weeks[0].weekStart) : '') : weekTitle(weekFilter);

  return (
    <div className="flex bg-gray-50 min-h-screen">
      <style>{STYLE}</style>
      <Navigation />

      <main className="an flex-1 sm-content md:ml-[var(--sm-sidebar-w,288px)] transition-[margin-left] duration-300 p-4 md:p-8 pt-20 md:pt-24 w-full max-w-screen-xl">

        <PageHeader
          title="System Analytics"
          description={`What the schedule needs, what it has, and where it falls short${activePeriod ? ` · ${activePeriod.name}` : ''}`}
          actions={
            <div className="flex items-center gap-2 flex-wrap">
              <label className="flex items-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-xs text-gray-600">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sr-only">Week</span>
                <select aria-label="Week" value={weekFilter} onChange={(e) => setWeekFilter(e.target.value)} className="bg-transparent border-none py-2 pr-2 text-xs font-medium text-gray-800 cursor-pointer focus:ring-0">
                  <option value="all">All weeks</option>
                  {weeks.map((w) => <option key={w.weekStart} value={w.weekStart}>{weekTitle(w.weekStart)}</option>)}
                </select>
              </label>
              <div className="flex rounded-md border border-gray-200 bg-white overflow-hidden divide-x divide-gray-200" role="group" aria-label="Employment" title="Filters the people lists (not the needs)">
                {(['All', 'Full-time', 'Part-time'] as const).map((type) => (
                  <button key={type} onClick={() => setEmploymentFilter(type)} aria-pressed={employmentFilter === type}
                    className={`px-3 py-2 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-900 ${employmentFilter === type ? 'bg-primary-900 text-white' : 'text-gray-700 hover:bg-gray-50'}`}>{type}</button>
                ))}
              </div>
              <button onClick={handleExportPDF} disabled={isExporting}
                className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-800 cursor-pointer hover:bg-gray-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-900">
                {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
                Export PDF
              </button>
            </div>
          }
        />

        {weeks.length === 0 && <p className="an-cap mt-8">No exam sessions were found{activePeriod ? ` in ${activePeriod.name}` : ''}.</p>}

        <div role="tablist" aria-label="Analytics views" className="an-tabs mt-6">
          <button role="tab" className="an-tab" aria-selected={activeTab === 'post'} onClick={() => setActiveTab('post')}>Result</button>
          <button role="tab" className="an-tab" aria-selected={activeTab === 'pre'} onClick={() => setActiveTab('pre')}>Needs and capacity</button>
        </div>

        <div id="analytics-report-container" className="pb-16">
          {isExporting && (
            <div className="flex flex-col items-center justify-center my-8 border-b border-[#002147] pb-6 bg-white p-6">
              <div className="flex justify-center items-center gap-8 mb-4">
                <img src={LOGO_HUE_BASE64} alt="HUE" className="h-16 object-contain" />
                <img src={LOGO_PHARMACY_BASE64} alt="Pharmacy" className="h-16 object-contain" />
                <img src={LOGO_DTU_BASE64} alt="DTU" className="h-16 object-contain" />
                <img src={LOGO_SESSION_MASTER_BASE64} alt="Session Master" className="h-16 object-contain" />
              </div>
              <div className="text-center text-sm text-slate-500 font-medium">
                Full Stack Developed by Prof. Mahmoud Elkhoudary<br />
                <span className="text-xs text-slate-500">Head of Digital Transformation Unit - Faculty of Pharmacy</span>
              </div>
              <h2 className="mt-6 text-2xl font-bold text-[#002147] uppercase font-display">Analytics report: {activeTab === 'pre' ? 'Needs and capacity' : 'Result'}</h2>
            </div>
          )}

          {/* ═════════════ RESULT ═════════════ */}
          {activeTab === 'post' && (
            <div role="tabpanel">
              <div className="mt-8">
                {!view.hasAssignments ? (
                  <p className="an-lead">Nothing is assigned yet{scopeText ? ` for ${scopeText}` : ''}, so every place counts as empty.</p>
                ) : complete ? (
                  <p className="an-lead">The schedule is complete: every place is filled and no hard rule is broken.</p>
                ) : (
                  <p className="an-lead">
                    {plural(view.shortTotal, 'place')} {view.shortTotal === 1 ? 'is' : 'are'} empty across {plural(view.defects.length, 'period')}
                    {view.hard > 0 ? `, and ${plural(view.hard, 'rule issue')} need${view.hard === 1 ? 's' : ''} attention` : ''}.
                  </p>
                )}
                {scopeText && <p className="an-cap">{scopeText}. Counts are places to fill, not people.</p>}
              </div>

              <dl className="an-figs">
                <Fig label="Places filled" value={filled} sub={`of ${view.needTotal.toLocaleString()} (${filledPct}%)`} bad={view.shortTotal > 0} onClick={() => showPeriods('Places by period', view.periods)} />
                <Fig label="Empty places" value={view.shortTotal} sub={view.shortTotal === 0 ? 'none' : `${view.short.head} Exam Supervisor, ${view.short.assist} Invigilator, ${view.short.cs} Committees`} bad={view.shortTotal > 0} onClick={() => showPeriods('Periods with empty places', view.defects)} />
                <Fig label="Rule issues" value={view.hard} sub={view.hard === 0 ? 'no hard rule broken' : 'days off, room limits, double booking'} bad={view.hard > 0} onClick={view.hard > 0 ? () => showTexts('Rule issues', selected.flatMap((w) => w.metrics.examples.hard)) : undefined} />
                <Fig label="Staff running" value={view.running.people} sub={view.running.moves === 0 ? 'nobody between buildings' : `${plural(view.running.moves, 'move')} between buildings`} bad={view.running.people > 0} onClick={view.running.people > 0 ? () => showTexts('Moves between buildings', selected.flatMap((w) => w.metrics.examples.crossBuilding)) : undefined} />
                <Fig label="Outside their role" value={view.acting} sub={view.acting === 0 ? 'everyone in their own role' : 'never allowed'} bad={view.acting > 0} />
                <Fig label="Workload gap" value={view.worstGap} sub={view.worstGap > cap ? `largest in a peer group, over the cap of ${cap}` : `largest in a peer group, cap ${cap}`} bad={view.worstGap > cap}
                  onClick={() => setSelectedDetail({ title: 'Workload gap by peer group', columns: ['Week', 'Peer group', 'People', 'Fewest', 'Most', 'Gap'], rows: view.cohortRows.map((c) => [fmtDay(c.week), c.cohort, c.count, c.min, c.max, c.spread]), numeric: [2, 3, 4, 5] })} />
              </dl>

              <Section title="Where places are empty" aside={view.defects.length ? `${plural(view.defects.length, 'period')}` : undefined}>
                {view.defects.length === 0 ? (
                  <p className="an-cap" style={{ marginTop: 0 }}>Every place of every period is filled.</p>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Periods with empty places" className="an-scroll overflow-x-auto">
                    <table className="an-table">
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th className="num">Exam Supervisor short</th>
                          <th className="num">Invigilator short</th>
                          <th className="num">Committees short</th>
                          <th className="num">Still usable</th>
                          <th className="num">Reserves</th>
                          <th>Main reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.defects.map((p) => {
                          const why = p.short.head > 0 ? p.headWhy[0] : p.short.assist > 0 ? p.assistWhy[0] : p.csWhy[0];
                          const usableNow = (p.short.head > 0 ? p.usable.es + p.usable.both : 0) + (p.short.assist > 0 ? p.usable.inv + p.usable.both : 0) + (p.short.cs > 0 ? p.usable.cs : 0);
                          return (
                            <tr key={`${p.date}-${p.period}`} onClick={() => showPeriod(p)} title="Show the details of this period" style={{ cursor: 'pointer' }}>
                              <td style={{ whiteSpace: 'nowrap' }}>{fmtDay(p.date)} · P{p.period}</td>
                              <td className={`num ${p.short.head > 0 ? 'an-short' : ''}`}>{p.short.head || '–'}</td>
                              <td className={`num ${p.short.assist > 0 ? 'an-short' : ''}`}>{p.short.assist || '–'}</td>
                              <td className={`num ${p.short.cs > 0 ? 'an-short' : ''}`}>{p.short.cs || '–'}</td>
                              <td className="num">{usableNow}</td>
                              <td className="num">{p.reserves}</td>
                              <td style={{ maxWidth: '34ch' }}>{why ? `${why.count} ${why.label}` : usableNow > 0 ? 'People are still usable: assign them, or run Dr. Mo Optimization.' : '–'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <p className="an-cap">Reserves are empty where places are short, because no one can be spared. &ldquo;Still usable&rdquo; counts people of the right role who are free and allowed in that period.</p>
                  </div>
                )}
              </Section>

              <Section title="Workload by peer group" aside={`shifts per person, cap on the gap ${cap}`}>
                <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
                  <div tabIndex={0} role="region" aria-label="Workload table" className="an-scroll overflow-x-auto">
                    <table className="an-table an-nowrap">
                      <thead>
                        <tr>
                          {selected.length > 1 && <th>Week</th>}
                          <th>Peer group</th>
                          <th className="num">People</th>
                          <th className="num">Fewest</th>
                          <th className="num">Average</th>
                          <th className="num">Most</th>
                          <th className="num">Gap</th>
                          <th>Against the cap</th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.cohortRows.map((c, i) => (
                          <tr key={i} onClick={() => showPeople(`${c.cohort} · week of ${fmtDay(c.week)}`, view.people.filter((p) => p.cohort === c.cohort && p.week === c.week))} title="Show these people" style={{ cursor: 'pointer' }}>
                            {selected.length > 1 && <td style={{ whiteSpace: 'nowrap' }}>{fmtDay(c.week)}</td>}
                            <td>{c.cohort}</td>
                            <td className="num">{c.count}</td>
                            <td className="num">{c.min}</td>
                            <td className="num">{c.mean}</td>
                            <td className="num">{c.max}</td>
                            <td className={`num ${c.spread > cap ? 'an-short' : ''}`}>{c.spread}</td>
                            <td className={c.spread > cap ? 'an-short' : undefined} style={c.spread > cap ? undefined : { color: 'var(--muted)' }}>{c.spread > cap ? `over by ${c.spread - cap}` : 'within the cap'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <figure style={{ margin: 0 }}>
                    <figcaption className="an-cap" style={{ marginTop: 0, marginBottom: 6 }}>Range of shifts. The dark part is the gap allowed by the cap, the hatched part is beyond it, the vertical tick is the average.</figcaption>
                    {view.cohortRows.map((c, i) => (
                      <RangeRow key={i} onClick={() => showPeople(`${c.cohort} · week of ${fmtDay(c.week)}`, view.people.filter((p) => p.cohort === c.cohort && p.week === c.week))} label={selected.length > 1 ? `${c.cohort} · ${fmtDay(c.week)}` : c.cohort} min={c.min} max={c.max} mean={c.mean} axisMax={view.axisMax} cap={cap} />
                    ))}
                  </figure>
                </div>
              </Section>

              <Section title="Who carries the most, and the least" aside="shifts in the selected weeks">
                <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
                  {view.loadLists.map((l, i) => (
                    <div key={l.name}>
                      <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span aria-hidden="true" style={{ width: 8, height: 8, background: catColor(i) }} />{l.name}
                      </h3>
                      <ul className="an-list" aria-label={`${l.name}: most shifts`}>
                        {l.most.map((p, k) => <li key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '.3rem 0' }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span><strong>{p.shifts}</strong></li>)}
                      </ul>
                      <p className="an-cap" style={{ margin: '10px 0 2px' }}>Fewest</p>
                      <ul className="an-list" aria-label={`${l.name}: fewest shifts`}>
                        {l.least.map((p, k) => <li key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '.3rem 0' }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span><strong>{p.shifts}</strong></li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Days on campus" aside={view.overDays > 0 ? `${plural(view.overDays, 'person-week')} above the weekly limit` : 'nobody above the weekly limit'}>
                <div style={{ maxWidth: 560 }}>
                  {view.daysGroups.map((g) => {
                    const max = Math.max(...g.data.map((x) => x.count));
                    return (
                      <div key={g.label} style={{ marginBottom: 18 }}>
                        <p className="an-cap" style={{ margin: '0 0 4px' }}>{g.label}</p>
                        {g.data.map((d) => (
                          <div key={d.days} onClick={() => showPeople(`${plural(d.days, 'day')} on campus · ${g.label.split(' (')[0]}`, d.who)} title="Show these people" style={{ display: 'grid', gridTemplateColumns: '5.5rem 1fr 3rem', alignItems: 'center', gap: 12, padding: '4px 0', fontSize: 13, cursor: 'pointer' }}>
                            <span>{plural(d.days, 'day')}</span>
                            <div className="an-track" role="img" aria-label={`${d.count} people worked ${d.days} days`}><div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(d.count / max) * 100}%`, background: 'var(--need)' }} /></div>
                            <span style={{ textAlign: 'right' }}><strong>{d.count}</strong></span>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </Section>

              {view.noteAfter.length > 0 && (
                <Section title="What this means">
                  <ul className="an-list">{view.noteAfter.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </Section>
              )}
            </div>
          )}

          {/* ═════════════ NEEDS AND CAPACITY ═════════════ */}
          {activeTab === 'pre' && (
            <div role="tabpanel">
              <div className="mt-8">
                {view.squeezed.length === 0 && view.noteBefore.length === 0 ? (
                  <p className="an-lead">Every period has enough people with the right role.</p>
                ) : (
                  <p className="an-lead">
                    {view.squeezed.length > 0
                      ? `${plural(view.squeezed.length, 'back-to-back pair')} of periods ${view.squeezed.length === 1 ? 'needs' : 'need'} more Exam Supervisors than exist.`
                      : `${plural(view.noteBefore.length, 'period')} ${view.noteBefore.length === 1 ? 'does' : 'do'} not have enough people.`}
                  </p>
                )}
                {scopeText && <p className="an-cap">{scopeText}. &ldquo;Available&rdquo; means not off that day.</p>}
              </div>

              <dl className="an-figs">
                <Fig label="Exam sessions" value={view.sessions} sub={`${plural(view.days, 'exam day')}`}
                  onClick={() => setSelectedDetail({
                    title: 'Exam sessions', columns: ['Exam', 'Date', 'Time', 'Students'], numeric: [3],
                    rows: raw.exams.filter((e) => e.exam_date && selected.some((w) => w.periods.some((p) => p.date === e.exam_date.slice(0, 10)))).map((e) => [e.subject_name, e.exam_date, e.start_time, e.student_count]),
                  })} />
                <Fig label="Rooms × periods" value={view.roomSlots} sub="rooms to staff" onClick={() => showPeriods('Rooms by period', view.periods)} />
                <Fig label="Exam Supervisor places" value={view.need.head} sub="one per written room" onClick={() => setSelectedDetail({ title: 'Exam Supervisor places by period', columns: ['Period', 'Needed', 'Available', 'Short'], numeric: [1, 2, 3], rows: view.capacity.map((c: any) => [c.label, c.needHead, c.availHead, Math.max(0, c.needHead - c.availHead)]) })} />
                <Fig label="Invigilator places" value={view.need.assist} sub="from the staffing ratios" onClick={() => setSelectedDetail({ title: 'Invigilator places by period', columns: ['Period', 'Needed', 'Available', 'Short'], numeric: [1, 2, 3], rows: view.capacity.map((c: any) => [c.label, c.needAssist, c.availAssist, Math.max(0, c.needAssist - c.availAssist)]) })} />
                <Fig label="Committees blocks" value={view.need.cs} sub="blocks of rooms" onClick={() => setSelectedDetail({ title: 'Committees blocks by period', columns: ['Period', 'Needed', 'Available', 'Short'], numeric: [1, 2, 3], rows: view.capacity.map((c: any) => [c.label, c.needCs, c.availCs, Math.max(0, c.needCs - c.availCs)]) })} />
                <Fig label="People available" value={view.staffByRole.es + view.staffByRole.inv + view.staffByRole.both + view.staffByRole.cs}
                  sub={`${view.staffByRole.es} Exam Sup., ${view.staffByRole.inv} Invig., ${view.staffByRole.both} both, ${view.staffByRole.cs} Comm.`}
                  onClick={() => setSelectedDetail({
                    title: 'People available', columns: ['Name', 'Role', 'Employment', 'Partial because'],
                    rows: [...new Map(view.people.map((p) => [p.id, p])).values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.name, p.role, p.employment, p.partialWhy || '–']),
                  })} />
              </dl>

              {view.noteBefore.length > 0 && (
                <Section title="Where capacity falls short">
                  <ul className="an-list">{view.noteBefore.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </Section>
              )}

              <Section title="Places against people, by period" aside="hatched bars: more places than people">
                {[
                  { title: 'Exam Supervisor places', cap: 'People available: Exam Supervisor and both-role staff.', need: 'needHead', avail: 'availHead' },
                  { title: 'Invigilator places', cap: 'People available: Invigilator and both-role staff.', need: 'needAssist', avail: 'availAssist' },
                  { title: 'Committees blocks', cap: 'One Committees Supervisor covers one block of rooms.', need: 'needCs', avail: 'availCs' },
                ].map((cfg, n) => (
                  <figure key={cfg.title} style={{ margin: n === 0 ? 0 : '2rem 0 0' }}>
                    <figcaption style={{ fontSize: 14, fontWeight: 600, marginBottom: 2 }}>{cfg.title}</figcaption>
                    <p className="an-cap" style={{ marginTop: 0 }}>{cfg.cap}</p>
                    <div tabIndex={0} role="region" aria-label={`${cfg.title} by period`} className="an-scroll overflow-x-auto">
                      <div style={{ height: 230, minWidth: Math.max(480, view.capacity.length * 34) }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={view.capacity} barGap={1} barCategoryGap="18%" margin={{ top: 6, right: 4, left: -18, bottom: 0 }} style={{ cursor: 'pointer' }}
                            onClick={(v: any) => v?.activeLabel && showPeriod(periodByLabel(v.activeLabel))}>
                            <ShortageDefs />
                            <CartesianGrid vertical={false} stroke="var(--rule)" />
                            <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: 'var(--rule)' }} tickLine={false} interval={0} angle={-45} textAnchor="end" height={46} />
                            <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                            <Tooltip content={<ChartTip />} cursor={{ fill: 'var(--wash)' }} />
                            <Legend verticalAlign="top" align="right" height={24} iconType="square" wrapperStyle={{ fontSize: 12 }} />
                            <Bar isAnimationActive={false} dataKey={cfg.need} name="Places needed" fill="var(--need)">
                              {view.capacity.map((c: any, i: number) => <Cell key={i} fill={c[cfg.need] > c[cfg.avail] ? 'url(#shortage)' : 'var(--need)'} />)}
                            </Bar>
                            <Bar isAnimationActive={false} dataKey={cfg.avail} name="People available" fill="var(--avail)" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </figure>
                ))}

                <details className="an-details" style={{ marginTop: 16 }}>
                  <summary>The same numbers as a table</summary>
                  <div tabIndex={0} role="region" aria-label="Capacity numbers per period" className="an-scroll overflow-auto" style={{ maxHeight: 340 }}>
                    <table className="an-table">
                      <thead>
                        <tr>
                          <th>Period</th>
                          <th className="num">Exam Sup. places</th><th className="num">Available</th>
                          <th className="num">Invigilator places</th><th className="num">Available</th>
                          <th className="num">Committees blocks</th><th className="num">Available</th>
                          <th>Enough?</th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.capacity.map((c: any, i: number) => {
                          const ok = c.needHead <= c.availHead && c.needAssist <= c.availAssist && c.needCs <= c.availCs;
                          return (
                            <tr key={i}>
                              <td style={{ whiteSpace: 'nowrap' }}>{c.label}</td>
                              <td className="num">{c.needHead}</td><td className="num">{c.availHead}</td>
                              <td className="num">{c.needAssist}</td><td className="num">{c.availAssist}</td>
                              <td className="num">{c.needCs}</td><td className="num">{c.availCs}</td>
                              <td className={ok ? undefined : 'an-short'}>{ok ? 'Yes' : 'Short'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              </Section>

              <div className="grid gap-x-12 lg:grid-cols-2">
                <Section title="Back-to-back periods" aside="15 minutes apart or less">
                  <p className="an-cap" style={{ marginTop: 0, marginBottom: 8 }}>An Exam Supervisor who just left a room cannot open another, so both periods need different supervisors.</p>
                  <div tabIndex={0} role="region" aria-label="Back-to-back periods" className="an-scroll overflow-auto" style={{ maxHeight: 320 }}>
                    <table className="an-table">
                      <thead><tr><th>Periods</th><th className="num">Different supervisors needed</th><th className="num">Available</th></tr></thead>
                      <tbody>
                        {view.pressure.slice(0, 14).map((p, i) => (
                          <tr key={i}>
                            <td style={{ whiteSpace: 'nowrap' }}>{fmtDay(p.date)} · P{p.fromPeriod} to P{p.toPeriod}</td>
                            <td className="num">{p.needed}</td>
                            <td className={`num ${p.needed > p.available ? 'an-short' : ''}`}>{p.available}{p.needed > p.available ? ` (${p.needed - p.available} short)` : ''}</td>
                          </tr>
                        ))}
                        {view.pressure.length === 0 && <tr><td colSpan={3}>No back-to-back periods.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Section>

                <Section title="Rooms per period">
                  <div style={{ height: 250 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={view.density} barCategoryGap="22%" margin={{ top: 6, right: 4, left: -18, bottom: 0 }} style={{ cursor: 'pointer' }}
                        onClick={(v: any) => v?.activeLabel && showPeriods(`Rooms on ${fmtDay(v.activeLabel)}`, view.periods.filter((p) => p.date === v.activeLabel))}>
                        <CartesianGrid vertical={false} stroke="var(--rule)" />
                        <XAxis dataKey="date" tickFormatter={fmtDay} tick={AXIS} axisLine={{ stroke: 'var(--rule)' }} tickLine={false} />
                        <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                        <Tooltip content={<ChartTip />} cursor={{ fill: 'var(--wash)' }} />
                        <Legend verticalAlign="top" align="right" height={24} iconType="square" wrapperStyle={{ fontSize: 12 }} />
                        {Array.from({ length: view.maxP }, (_, i) => (
                          <Bar key={i} isAnimationActive={false} dataKey={`P${i + 1}`} name={`Period ${i + 1}`} stackId="a" fill={['#002147', '#4a6fa5', '#9fb4d4', '#cfd9e8', '#e6ecf4'][i % 5]} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Section>
              </div>

              <Section title="Most used rooms" aside="select a bar to see its exams">
                <div style={{ height: Math.max(300, view.roomUsage.length * 26) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={view.roomUsage} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }}
                      onClick={(v: any) => v?.activePayload?.[0]?.payload && handleRoomClick(v.activePayload[0].payload)}>
                      <CartesianGrid horizontal={false} stroke="var(--rule)" />
                      <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} />
                      <YAxis dataKey="name" type="category" width={120} interval={0} tick={AXIS} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTip />} cursor={{ fill: 'var(--wash)' }} />
                      <Bar isAnimationActive={false} dataKey="count" name="Periods used" fill="var(--need)" barSize={11} style={{ cursor: 'pointer' }}>
                        <LabelList dataKey="count" position="right" fill="var(--muted)" fontSize={11} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Section>
            </div>
          )}

          {isExporting && (
            <div className="mt-12 pt-6 border-t-2 border-slate-200 flex justify-between items-center text-xs text-slate-500 font-medium">
              <div>Generated on {new Date().toLocaleString()}</div>
              <div>Developed by <strong>Prof. Mahmoud Elkhoudary</strong></div>
              <div>Session Master — Analytics</div>
            </div>
          )}
        </div>
      </main>

      {selectedDetail && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40" role="dialog" aria-modal="true" aria-label={selectedDetail.title}>
          <div className="an bg-white rounded-md border border-gray-200 shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900 text-sm">{selectedDetail.title}</h3>
              <button onClick={() => setSelectedDetail(null)} aria-label="Close" className="p-1.5 rounded text-gray-600 hover:bg-gray-100 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto an-scroll px-5 py-2">
              {selectedDetail.note && <p className="an-cap" style={{ marginTop: 4 }}>{selectedDetail.note}</p>}
              {selectedDetail.rows.length === 0 ? (
                <p className="an-cap">No records found.</p>
              ) : (
                <table className="an-table">
                  <thead><tr>{selectedDetail.columns.map((c, i) => <th key={i} className={selectedDetail.numeric?.includes(i) ? 'num' : undefined}>{c}</th>)}</tr></thead>
                  <tbody>{selectedDetail.rows.map((row, idx) => (
                    <tr key={idx}>{row.map((cell, i) => <td key={i} className={selectedDetail.numeric?.includes(i) ? 'num' : undefined}>{cell}</td>)}</tr>
                  ))}</tbody>
                </table>
              )}
              <p className="an-cap">{plural(selectedDetail.rows.length, 'row')}</p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 flex justify-end">
              <button onClick={() => setSelectedDetail(null)} className="px-4 py-1.5 rounded-md border border-gray-300 text-sm font-medium text-gray-800 hover:bg-gray-50 cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
