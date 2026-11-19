// Role-account portals (control, reports). Each runs in its own profile:
//   CAPTURE_PROFILE=control node login.mjs   -> sign in with the control account, close the window
//   CAPTURE_PROFILE=control node roles.mjs   -> view-only stills of the control portal
// Same for CAPTURE_PROFILE=reports (admin_reports account). Never presses Add / Delete / Submit.
import fs from 'node:fs';
import { openApp, BASE, blur, sleep } from './rig.mjs';
const OUT = '../promo_whyme_ar/assets/stills';
const ROLE = process.env.CAPTURE_PROFILE;
const ROUTE = { control: '/control-portal', reports: '/admin-reports' }[ROLE];
if (!ROUTE) throw new Error('set CAPTURE_PROFILE=control or reports');
const { browser, page: p } = await openApp({ scale: 2 });
await p.goto(BASE + ROUTE, { waitUntil: 'networkidle2', timeout: 120000 }); await sleep(6000);
if (p.url().includes('/login')) throw new Error(`not signed in as ${ROLE}`);
await p.addStyleTag({ content: '::-webkit-scrollbar{display:none!important} nextjs-portal{display:none!important}' });
const snap = async (name, opts = {}) => { await blur(p); await sleep(300); fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: `${OUT}/${name}.png`, ...opts }); console.log('saved', name); };
await snap(`r_${ROLE}`);
await snap(`r_${ROLE}_full`, { fullPage: true });
// visit each tab-like button in the portal header (navigation only)
const tabs = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.closest('nav, [role=tablist], .rounded-full') && b.textContent.trim().length < 30 && !/sign out|delete|add|submit|approve|reject|send|email/i.test(b.textContent)).map((b) => b.textContent.trim()));
console.log('tabs', JSON.stringify(tabs));
for (const [i, t] of tabs.slice(0, 5).entries()) {
  await p.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t); b && b.click(); }, t);
  await sleep(2000); await snap(`r_${ROLE}_tab${i + 1}`);
}
await browser.close();
