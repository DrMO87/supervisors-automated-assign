// Focused section stills (2x) of Settings / Staff / Schedule, by heading text. READ-ONLY.
import { openApp, go, blur, clickText, sleep } from './rig.mjs';
import fs from 'node:fs';
const OUT = '../promo_whyme_ar/assets/stills';
const only = process.argv.slice(2);

async function section(p, heading, file, pad = 16) {
  await blur(p);
  const box = await p.evaluate((heading) => {
    const els = [...document.querySelectorAll('h1,h2,h3,h4,p,span,div,label')].filter((e) => e.children.length <= 2 && e.offsetParent !== null && e.textContent.trim().startsWith(heading));
    els.sort((a, b) => a.textContent.length - b.textContent.length);
    let el = els[0]; if (!el) return null;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (/rounded-(xl|2xl|3xl)/.test(a.className || '') && r.width > 700) { el = a; break; }
    }
    el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -24);
    const r = el.getBoundingClientRect();
    return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height };
  }, heading);
  if (!box) { console.warn('no section', heading); return; }
  await sleep(500);
  fs.mkdirSync(OUT, { recursive: true });
  await p.screenshot({ path: `${OUT}/${file}.png`, captureBeyondViewport: true,
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.w + 2 * pad, height: Math.min(box.h + 2 * pad, 3000) } });
  console.log('saved', file, Math.round(box.w), 'x', Math.round(box.h));
}

const jobs = {
  settings: async (p) => {
    await go(p, '/settings', { wait: 5000 });
    await clickText(p, 'All Settings & Full View'); await sleep(1500);
    await section(p, 'Consecutive Shifts Policy', 'x_consecutive');
    await section(p, 'Staff Availability & Weekly Off-Days Policy', 'x_availability');
    await section(p, 'Room Capacity Tier Brackets', 'x_tiers');
    await section(p, 'Interactive Classroom Architectural Blueprint', 'x_blueprint');
    await section(p, 'Role Strictness & Workload Balancing Fairness', 'x_fairness');
    await section(p, 'Standby Reserve Staff', 'x_reserves');
    await section(p, 'Committees Supervisor', 'x_committees');
    await section(p, 'One-Click Operational Presets', 'x_presets');
    await section(p, 'Operational Roster Architecture HUD', 'x_hud');
  },
  staff: async (p) => {
    await go(p, '/staff', { wait: 7000 });
    await clickText(p, 'Days & Availability'); await sleep(1000);
    await blur(p); await sleep(300);
    await p.screenshot({ path: `${OUT}/s12_staff_days.png` }); console.log('saved s12_staff_days');
    await clickText(p, 'Special Conditions'); await sleep(800);
    // expand the first row that carries a condition badge (chevron button), view only
    const ok = await p.evaluate(() => {
      const row = [...document.querySelectorAll('table tbody tr')].find((tr) => /\bP\b|OL-|Health|Feeding|Mother/i.test(tr.innerText));
      if (!row) return false; row.scrollIntoView({ block: 'center' });
      // only the expand chevron; never the edit / delete actions
      const chev = row.querySelector('svg.lucide-chevron-right, svg.lucide-chevron-down');
      const btn = chev && chev.closest('button, td');
      if (!btn || /delete|trash|edit/i.test(btn.outerHTML.slice(0, 300))) return false;
      btn.click(); return true;
    });
    await sleep(1500); await blur(p);
    if (ok) { await p.screenshot({ path: `${OUT}/s08_staff_health_row.png` }); console.log('saved s08_staff_health_row'); }
  },
  health_form: async (p) => {
    await go(p, '/staff', { wait: 7000 });
    await clickText(p, 'Special Conditions'); await sleep(800);
    // open the edit form of the first row with the health badge (P / M), view only
    const ok = await p.evaluate(() => {
      const row = [...document.querySelectorAll('table tbody tr')].find((tr) => [...tr.querySelectorAll('td')].some((td) => /^\s*(M|P|M, ?P)\s*$/.test(td.innerText)));
      if (!row) return false; row.scrollIntoView({ block: 'center' });
      const pen = row.querySelector('svg.lucide-pencil, svg.lucide-edit, svg.lucide-square-pen, svg.lucide-pen-square');
      const btn = pen && pen.closest('button'); if (!btn) return false; btn.click(); return true;
    });
    if (!ok) { console.warn('no health row / edit button'); return; }
    await sleep(1500);
    await section(p, 'Special Conditions', 'x_health_form', 20);
    await p.screenshot({ path: `${OUT}/s08_health_modal.png` }); console.log('saved s08_health_modal');
    await p.keyboard.press('Escape'); await sleep(300);
    try { await clickText(p, 'Cancel', 'button'); } catch {}
  },
  schedule: async (p) => {
    await go(p, '/dashboard', { wait: 7000 });
    for (const [i, y] of [[1, 820], [2, 1500]].entries()) {
      await p.evaluate((y) => { const s = [...document.querySelectorAll('main, [class*=overflow-y-auto]')].find((e) => e.scrollHeight > e.clientHeight + 200) || document.scrollingElement; s.scrollTo(0, y); window.scrollTo(0, y); }, y);
      await sleep(1200); await blur(p);
      await p.screenshot({ path: `${OUT}/s11_day_cards_${i + 1}.png` }); console.log('saved s11_day_cards', i + 1);
    }
    await p.evaluate(() => window.scrollTo(0, 0));
    try { await clickText(p, 'Audit', 'a, button, span'); await sleep(2500); await blur(p);
      await p.screenshot({ path: `${OUT}/s16_audit.png` }); console.log('saved s16_audit'); } catch (e) { console.warn(e.message); }
  },
};

const { browser, page } = await openApp({ scale: 2 });
for (const [id, fn] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue;
  try { await fn(page); } catch (e) { console.warn(id, 'FAILED', e.message); }
}
await browser.close();
