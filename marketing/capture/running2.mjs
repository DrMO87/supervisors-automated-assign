// Running staff (a non-first period) + period reserves dialog. View only: opens dialogs, never presses
// Auto-fill / Assign / Add / Remove.
import fs from 'node:fs';
import { openApp, go, blur, sleep } from './rig.mjs';
const OUT = '../promo_whyme_ar/assets/stills';
const snap = async (p, name) => { await blur(p); await sleep(300); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log('saved', name); };
const { browser, page: p } = await openApp({ scale: 2 });
await go(p, '/dashboard', { wait: 4000 });
await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /ADD RUNNING STAFF/i.test(b.textContent) && b.offsetParent), { timeout: 90000 });
await sleep(1500);
const info = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /ADD RUNNING STAFF|EDIT RESERVES/i.test(b.textContent))
  .map((b, i) => ({ i, t: b.textContent.trim(), vis: !!b.offsetParent, row: (b.closest('div')?.parentElement?.textContent || '').match(/Period\s*\d[^\n]{0,20}/)?.[0] })));
console.log(JSON.stringify(info));
// exact button text only: the period header button also contains these words
const clickNth = (re, n) => p.evaluate((re, n) => { const bs = [...document.querySelectorAll('button')].filter((b) => new RegExp(`^\\s*${re}\\s*$`, 'i').test(b.textContent) && b.offsetParent);
  const b = bs[n]; if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; }, re, n);
// running staff for the second period of the first day
if (await clickNth('ADD RUNNING STAFF', 1)) { await sleep(2500); await snap(p, 'p_running_add');
  const opened = await p.evaluate(() => { const b = [...document.querySelectorAll('button, summary')].find((x) => /All Free Running Candidates/i.test(x.textContent) && x.offsetParent); if (b) { b.click(); return true; } return false; });
  if (opened) { await sleep(1200); await snap(p, 'p_running_candidates'); }
  await p.keyboard.press('Escape'); await sleep(600);
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^\s*Close\s*$/.test(x.textContent) && x.offsetParent); b && b.click(); }); await sleep(600);
}
if (await clickNth('EDIT RESERVES', 0)) { await sleep(2500); await snap(p, 'p_reserves_modal'); }
await browser.close();
