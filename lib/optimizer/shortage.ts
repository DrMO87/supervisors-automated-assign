import type { Staff } from '@/types/database.types';
import { isNewStaff, isStaticallyAvailable, type OptContext } from './context';
import type { SlotShortage, SolverModel, UnstaffedRoom } from './types';

/**
 * Roles are never bent: a chemist is never an Exam Supervisor, a Teaching Assistant is never an Invigilator, and a
 * Demonstrator is whichever the profile says. So when a room cannot be staffed, it stays empty and is REPORTED, with
 * the numbers behind it and ways to close the gap by changing the inputs.
 */
export function analyzeShortages(
  ctx: OptContext,
  model: SolverModel,
  unfilled: Array<{ date: string; period: number; room: string; slot: number; missingHeads: number; missingAssistants: number }>
): { unstaffed: UnstaffedRoom[]; shortages: SlotShortage[]; suggestions: string[] } {
  const unstaffed = unfilled
    .map((u) => ({ date: u.date, period: u.period, room: u.room, missingHeads: u.missingHeads, missingAssistants: u.missingAssistants }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period || a.room.localeCompare(b.room));
  if (unfilled.length === 0) return { unstaffed, shortages: [], suggestions: [] };

  // supply and demand per period (supply = people of the right role who are not off that day, ignoring other duties)
  const need = new Map<number, { h: number; a: number }>();
  const supply = new Map<number, { h: Set<number>; a: Set<number> }>();
  for (const g of ctx.groups) {
    const n = need.get(g.slot) || { h: 0, a: 0 };
    n.h += g.need.head; n.a += g.need.assist; need.set(g.slot, n);
  }
  for (const p of model.positions) {
    if (p.role === 'cs') continue;
    const sup = supply.get(p.slot) || { h: new Set<number>(), a: new Set<number>() };
    for (const [s, cost] of p.cands) if (cost === 0) (p.role === 'head' ? sup.h : sup.a).add(s);
    supply.set(p.slot, sup);
  }
  const slotLabel = (slot: number) => `${ctx.slots[slot].date} · Period ${ctx.slots[slot].period}`;
  const deficitSlots = [...new Set(unfilled.map((u) => u.slot))];
  const shortages: SlotShortage[] = deficitSlots.map((slot) => ({
    date: ctx.slots[slot].date,
    period: ctx.slots[slot].period,
    needHeads: need.get(slot)?.h || 0,
    eligibleHeads: supply.get(slot)?.h.size || 0,
    needAssistants: need.get(slot)?.a || 0,
    eligibleAssistants: supply.get(slot)?.a.size || 0,
  })).sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

  const suggestions: string[] = [];
  const headGaps = unfilled.filter((u) => u.missingHeads > 0);
  const assistGaps = unfilled.filter((u) => u.missingAssistants > 0);

  if (headGaps.length > 0) {
    const worst = [...shortages].filter((s) => s.needHeads > s.eligibleHeads).sort((a, b) => (b.needHeads - b.eligibleHeads) - (a.needHeads - a.eligibleHeads)).slice(0, 3);
    for (const s of worst) {
      suggestions.push(`${s.date} · Period ${s.period}: ${s.needHeads} rooms each need an Exam Supervisor, but only ${s.eligibleHeads} people with that role are available that day.`);
    }
    // enough people with the role exist in the period, but they are busy, at their weekly days limit, or would have to run between buildings
    const crowded = shortages.filter((s) => {
      const slot = ctx.slots.findIndex((x) => x.date === s.date && x.period === s.period);
      return s.needHeads <= s.eligibleHeads && headGaps.some((u) => u.slot === slot);
    });
    if (crowded.length > 0) {
      const names = crowded.slice(0, 3).map((s) => `${s.date} Period ${s.period}`).join(', ');
      suggestions.push(
        `In ${names} there are enough people with the Exam Supervisor role, but they are already on duty elsewhere, at their weekly days limit, or would have to run between buildings. Raising the weekly days limit, or adding Exam Supervisors, would close it.`
      );
    }
    // Demonstrators are the only group whose role can be changed in the profile (Invigilator -> Invigilator / Exam Supervisor)
    const headSlots = new Set(headGaps.map((u) => u.slot));
    const candidates: Array<{ staff: Staff; gaps: number }> = [];
    ctx.staff.forEach((st) => {
      // only the older Demonstrators (two-part names) are suggested; this year's newer staff are not
      if (st.job_title !== 'Demonstrator' || st.supervision_role !== 'Invigilator' || isNewStaff(st)) return;
      const covered = new Set<number>();
      for (const g of ctx.groups) {
        if (!headSlots.has(g.slot) || covered.has(g.slot)) continue;
        if (headGaps.some((u) => u.slot === g.slot && u.room === (g.roomName || 'Room')) && isStaticallyAvailable(ctx, st, g)) covered.add(g.slot);
      }
      if (covered.size > 0) candidates.push({ staff: st, gaps: covered.size });
    });
    candidates.sort((a, b) => b.gaps - a.gaps);
    if (candidates.length > 0) {
      suggestions.push(
        `Set these older Demonstrators (two-part names) to "Invigilator / Exam Supervisor" in their profile. They can then be Exam Supervisor in one period and Invigilator in the next, which is what closes back-to-back gaps: ` +
        candidates.slice(0, 10).map((c) => `${c.staff.name} (free for ${c.gaps} short period${c.gaps > 1 ? 's' : ''})`).join(', ') + '.'
      );
    } else {
      suggestions.push('No older Demonstrator (two-part name) is free for the short Exam Supervisor places. Add Exam Supervisors, or check the days off of the people who already have that role.');
    }
  }

  if (assistGaps.length > 0) {
    const worst = [...shortages].filter((s) => s.needAssistants > s.eligibleAssistants).sort((a, b) => (b.needAssistants - b.eligibleAssistants) - (a.needAssistants - a.eligibleAssistants)).slice(0, 3);
    for (const s of worst) {
      suggestions.push(`${s.date} · Period ${s.period}: the rooms need ${s.needAssistants} Invigilators, but only ${s.eligibleAssistants} people with that role are available that day.`);
    }
    suggestions.push('To close Invigilator gaps: add Invigilators, review days off, or lower the staffing ratio / merge rooms that hold only a few students in that period.');
  }

  // a lighter period on the same day, where an exam could move to
  const spare: string[] = [];
  for (const slot of deficitSlots) {
    const day = ctx.slots[slot].day;
    const lighter = ctx.days[day].slots
      .filter((t) => t !== slot && !deficitSlots.includes(t))
      .map((t) => ({ t, free: (supply.get(t)?.h.size || 0) - (need.get(t)?.h || 0) }))
      .filter((x) => x.free > 0)
      .sort((a, b) => b.free - a.free)[0];
    if (lighter) spare.push(`${slotLabel(slot)} → ${slotLabel(lighter.t)} (${lighter.free} spare Exam Supervisors)`);
  }
  if (spare.length > 0) suggestions.push(`Moving an exam to a lighter period of the same day would also help: ${spare.slice(0, 4).join('; ')}.`);

  return { unstaffed, shortages, suggestions };
}
