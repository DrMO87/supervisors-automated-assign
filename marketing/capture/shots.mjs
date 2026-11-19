// Shot pass for «لماذا أنا؟». 2x stills (3840x2160) + tall full-page stills for pans. READ-ONLY:
// navigation, view presets, tabs and report dialogs only; dialogs are dismissed, nothing is saved.
// usage: node shots.mjs [shotId ...]
import { openApp, go, still, clickText, sleep } from './rig.mjs';
const OUT = '../promo_whyme_ar/assets/stills';
const only = process.argv.slice(2);

const shots = {
  s01_home: async (p) => { await go(p, '/', { wait: 5000 }); await still(p, `${OUT}/s01_home.png`); },
  s02_schedule: async (p) => { await go(p, '/dashboard', { wait: 6000 }); await still(p, `${OUT}/s02_schedule.png`);
    await still(p, `${OUT}/s02_schedule_full.png`, { fullPage: true, clip: undefined }); },
  s03_staff_scores: async (p) => { await go(p, '/staff', { wait: 5000 }); await clickText(p, 'Workload & Scores'); await sleep(800);
    await still(p, `${OUT}/s03_staff_scores.png`); },
  s04_fairness: async (p) => { await go(p, '/assignments', { wait: 4000 }); await clickText(p, 'Fairness Report'); await sleep(2500);
    await still(p, `${OUT}/s04_fairness.png`); },
  s05_analytics_after: async (p) => { await go(p, '/analytics', { wait: 5000 }); await clickText(p, 'After Assign', 'button, div[role=button], [class*=cursor-pointer]'); await sleep(2500);
    await still(p, `${OUT}/s05_analytics_after.png`); await still(p, `${OUT}/s05_analytics_after_full.png`, { fullPage: true }); },
  s07_staff_conditions: async (p) => { await go(p, '/staff', { wait: 5000 }); await clickText(p, 'Special Conditions'); await sleep(800);
    await still(p, `${OUT}/s07_staff_conditions.png`); },
  s09_rooms: async (p) => { await go(p, '/rooms', { wait: 4000 }); await still(p, `${OUT}/s09_rooms.png`); },
  s12_staff_days: async (p) => { await go(p, '/staff', { wait: 5000 }); await clickText(p, 'Days & Availability'); await sleep(800);
    await still(p, `${OUT}/s12_staff_days.png`); },
  s14_swaps: async (p) => { await go(p, '/swaps', { wait: 6000 }); await still(p, `${OUT}/s14_swaps.png`); },
  s16_audit: async (p) => { await go(p, '/dashboard', { wait: 6000 }); await clickText(p, 'View Audit'); await sleep(2500);
    await still(p, `${OUT}/s16_audit.png`); },
  s17_reports: async (p) => { await go(p, '/reports', { wait: 5000 }); await still(p, `${OUT}/s17_reports.png`); },
  s20_settings: async (p) => {
    await go(p, '/settings', { wait: 5000 });
    const tabs = ['Availability & Shifts', 'Staffing Ratios', 'Standby Reserves', 'Workload Fairness'];
    for (const [i, t] of tabs.entries()) {
      try { await clickText(p, t); await sleep(1200); await p.evaluate(() => window.scrollTo(0, 0));
        await still(p, `${OUT}/s20_settings_${i + 1}.png`); await still(p, `${OUT}/s20_settings_${i + 1}_full.png`, { fullPage: true }); }
      catch (e) { console.warn(t, e.message); }
    }
  },
};

const { browser, page } = await openApp({ scale: 2 });
for (const [id, fn] of Object.entries(shots)) {
  if (only.length && !only.includes(id)) continue;
  try { await fn(page); } catch (e) { console.warn(id, 'FAILED', e.message); }
}
await browser.close();
