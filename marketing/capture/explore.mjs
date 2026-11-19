// Exploration pass: one blurred 1x still of each main route, to plan shots. Read-only.
import { openApp, go, still } from './rig.mjs';
const routes = ['/', '/dashboard', '/staff', '/assignments', '/exams', '/rooms', '/analytics', '/reports', '/swaps', '/settings', '/control-portal'];
const { browser, page } = await openApp({ scale: 1 });
for (const r of routes) {
  try {
    await go(page, r, { wait: 5000 });
    await still(page, `explore/${(r.slice(1) || 'home')}.png`);
    const h = await page.evaluate(() => document.body.scrollHeight);
    if (h > 1400) await still(page, `explore/${(r.slice(1) || 'home')}_full.png`, { fullPage: true });
  } catch (e) { console.warn(r, e.message); }
}
await browser.close();
