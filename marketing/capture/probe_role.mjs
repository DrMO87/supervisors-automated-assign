// Diagnoses a role profile: is there a Supabase session cookie, and where does /control-portal land?
import { openApp, BASE, sleep } from './rig.mjs';
const { browser, page: p } = await openApp({ scale: 1 });
const hops = [];
p.on('framenavigated', (f) => { if (f === p.mainFrame()) hops.push(f.url().replace(BASE, '')); });
await p.goto(BASE + '/', { waitUntil: 'networkidle2', timeout: 120000 }); await sleep(3000);
const cookies = (await p.cookies()).map((c) => c.name).filter((n) => /sb-|supabase|auth/i.test(n));
console.log('auth cookies:', cookies.length ? cookies.join(', ') : 'none');
console.log('hops from /:', hops.join(' -> '));
hops.length = 0;
await p.goto(BASE + '/control-portal', { waitUntil: 'networkidle2', timeout: 120000 }); await sleep(5000);
console.log('hops from /control-portal:', hops.join(' -> '));
await browser.close();
