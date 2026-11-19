// Demo swap request (approved by Dr. Mo on 2026-11-19): submit ONE request from the staff portal, capture it
// pending, then REJECT it (never approve: approval rewrites the schedule). Names are blurred in every frame.
import fs from 'node:fs';
import { openApp, go, blur, clickText, sleep } from './rig.mjs';
const OUT = '../promo_whyme_ar/assets/stills';
const DATE = process.env.SWAP_DATE || '2026-11-15';
const snap = async (p, name) => { await blur(p); await sleep(300); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log('saved', name); };
const setVal = (p, sel, val) => p.evaluate((sel, val) => {
  const el = document.querySelector(sel); if (!el) return false;
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true;
}, sel, val);
const options = (p, i) => p.evaluate((i) => [...document.querySelectorAll('form select')][i]?.options ? [...[...document.querySelectorAll('form select')][i].options].filter((o) => o.value && !o.disabled).map((o) => o.value) : [], i);

const { browser, page: p } = await openApp({ scale: 2 });
await go(p, '/staff-portal', { wait: 6000 });
await setVal(p, 'form input[type=date]', DATE); await sleep(2500);
await setVal(p, 'form select:nth-of-type(1)', '1');
const sels = await p.evaluate(() => document.querySelectorAll('form select').length);
console.log('selects', sels);
await sleep(2500);
const rooms = await options(p, 1); if (!rooms.length) throw new Error('no rooms for ' + DATE);
await p.evaluate((v) => { const el = document.querySelectorAll('form select')[1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); }, rooms[0]);
await sleep(1200);
const staff = await options(p, 2); if (!staff.length) throw new Error('no assigned staff in room');
await p.evaluate((v) => { const el = document.querySelectorAll('form select')[2]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); }, staff[0]);
await sleep(800);
const repl = (await options(p, 3)).filter((v) => v !== staff[0]);
await p.evaluate((v) => { const el = document.querySelectorAll('form select')[3]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); }, repl[0]);
await sleep(800);
await snap(p, 'd_swap_form_filled');
await clickText(p, 'Submit Swap Request', 'button'); await sleep(3000);
await snap(p, 'd_swap_submitted');
const err = await p.evaluate(() => document.body.innerText.match(/Failed to submit[^\n]*|You can only swap[^\n]*|cannot be the same[^\n]*/)?.[0]);
if (err) throw new Error(err);

try { await clickText(p, 'Swap Log', 'button'); await sleep(2000); await snap(p, 'd_swaplog_pending'); } catch (e) { console.warn(e.message); }

await go(p, '/swaps', { wait: 5000 });
const pending = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /^\s*Reject\s*$/.test(b.textContent)).length);
console.log('pending rows', pending);
await snap(p, 'd_swaps_pending');
if (pending === 1) {
  await clickText(p, 'Reject', 'button'); await sleep(3000);
  await go(p, '/swaps', { wait: 4000 }); await snap(p, 'd_swaps_rejected');
  console.log('rejected');
} else console.warn('NOT rejecting automatically: expected exactly 1 pending row, found', pending);
await browser.close();
