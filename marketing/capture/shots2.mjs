// Second pass: roles / portals, swaps, reserves, running staff, analytics. READ-ONLY: navigation, tabs and
// opening view dialogs only. Never presses Approve / Reject / Submit / Add / Auto-fill / Delete.
import fs from 'node:fs';
import { openApp, go, blur, clickText, sleep, BASE } from './rig.mjs';
const OUT = '../promo_whyme_ar/assets/stills';
const only = process.argv.slice(2);
const snap = async (p, name, opts = {}) => { await blur(p); await sleep(300); fs.mkdirSync(OUT, { recursive: true });
  await p.screenshot({ path: `${OUT}/${name}.png`, ...opts }); console.log('saved', name); };
const close = async (p) => { await p.keyboard.press('Escape'); await sleep(400); };

const jobs = {
  staff_portal: async (p) => {
    await go(p, '/staff-portal', { wait: 6000 });
    await snap(p, 'p_staff_swap');
    for (const [txt, name] of [['Swap Log', 'p_staff_swaplog'], ['Manage Reserves', 'p_staff_reserves'], ['Admin Reports', 'p_staff_all']]) {
      try { await clickText(p, txt, 'button'); await sleep(1800); await snap(p, name); } catch (e) { console.warn(txt, e.message); }
    }
  },
  hod: async (p) => { await go(p, '/hod-portal', { wait: 5000 }); await snap(p, 'p_hod');
    try { await clickText(p, 'Open Swap Tool', 'button'); await sleep(1500); await snap(p, 'p_hod_swap'); await close(p); } catch (e) { console.warn(e.message); } },
  swaps: async (p) => { await go(p, '/swaps', { wait: 5000 }); await snap(p, 'p_swaps'); },
  roles: async (p) => { await go(p, '/dashboard', { wait: 6000 });
    try { await clickText(p, 'View roles', 'button, a, span, div'); await sleep(1500); await snap(p, 'p_roles'); await close(p); } catch (e) { console.warn(e.message); } },
  running: async (p) => {
    await go(p, '/dashboard', { wait: 7000 });
    try { await clickText(p, 'View details', 'a, button, span, div'); await sleep(1500); await snap(p, 'p_running_monitor'); await close(p); } catch (e) { console.warn(e.message); }
    await go(p, '/dashboard', { wait: 7000 });
    // the second period of the first day has runners drawn from period 1
    const ok = await p.evaluate(() => {
      const btns = [...document.querySelectorAll('button')].filter((b) => /ADD RUNNING STAFF/i.test(b.textContent) && b.offsetParent);
      const b = btns[1] || btns[0]; if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true;
    });
    if (ok) { await sleep(2000); await snap(p, 'p_running_add');
      try { await clickText(p, 'All Free Running Candidates', 'button, summary, div'); await sleep(1000); await snap(p, 'p_running_candidates'); } catch {}
      await close(p); }
  },
  reserves: async (p) => {
    await go(p, '/dashboard', { wait: 7000 });
    const ok = await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /EDIT RESERVES/i.test(x.textContent) && x.offsetParent);
      if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; });
    if (ok) { await sleep(1800); await snap(p, 'p_reserves_modal'); await close(p); }
  },
  analytics: async (p) => {
    await go(p, '/analytics', { wait: 6000 });
    await snap(p, 'p_an_before');
    await snap(p, 'p_an_before_full', { fullPage: true });
    try { await clickText(p, 'After Assign', 'button, div, h3'); await sleep(2500); } catch {}
    await snap(p, 'p_an_after_full', { fullPage: true });
  },
  login: async (p) => { // the sign-in page, to show "one door, several roles" (no typing)
    const ctx = await p.browser().createBrowserContext(); const q = await ctx.newPage();
    await q.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
    await q.goto(BASE + '/login', { waitUntil: 'networkidle2' }); await sleep(2500);
    await q.screenshot({ path: `${OUT}/p_login.png` }); console.log('saved p_login'); await ctx.close();
  },
};

const { browser, page } = await openApp({ scale: 2 });
for (const [id, fn] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue;
  try { await fn(page); } catch (e) { console.warn(id, 'FAILED', e.message); }
}
await browser.close();
