// Builds blur_names.json from the app's own Staff page, read in the signed-in session. Names stay on this machine.
import fs from 'node:fs';
import path from 'node:path';
import { openApp, go, sleep } from './rig.mjs';
const { browser, page } = await openApp();
await go(page, '/staff', { wait: 5000 });
const info = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('table thead th')].map((th) => th.textContent.trim());
  const nameCol = heads.findIndex((h) => /name|الاسم/i.test(h));
  const rows = [...document.querySelectorAll('table tbody tr')];
  const names = new Set();
  for (const tr of rows) {
    const tds = tr.querySelectorAll('td');
    const cell = tds[nameCol >= 0 ? nameCol : 0];
    if (!cell) continue;
    // a name cell may also hold the e-mail / title on a second line
    for (const t of cell.innerText.split('\n').map((s) => s.trim()).filter(Boolean)) names.add(t);
  }
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length === 0 && /@/.test(el.textContent)) names.add(el.textContent.trim());
  }
  return { heads, rows: rows.length, names: [...names] };
});
console.log('headers', info.heads.join(' | '));
console.log('rows', info.rows, 'entries', info.names.length);
const set = new Set();
for (const n of info.names) { if (n.length < 4 || /^\d/.test(n)) continue; set.add(n); const p = n.split(/\s+/); if (p.length > 2) set.add(p.slice(0, 2).join(' ')); }
fs.writeFileSync(path.join(import.meta.dirname, 'blur_names.json'), JSON.stringify([...set]));
await browser.close();
