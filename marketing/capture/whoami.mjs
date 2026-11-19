// Prints only the signed-in e-mail and role fields of a capture profile (decoded locally from the auth cookie).
import { openApp, BASE, sleep } from './rig.mjs';
const { browser, page: p } = await openApp({ scale: 1 });
await p.goto(BASE + '/login', { waitUntil: 'networkidle2', timeout: 120000 }); await sleep(1500);
const parts = (await p.cookies()).filter((c) => c.name.startsWith('sb-') && c.name.includes('auth-token')).sort((a, b) => a.name.localeCompare(b.name));
let raw = parts.map((c) => decodeURIComponent(c.value)).join('');
if (raw.startsWith('base64-')) raw = Buffer.from(raw.slice(7), 'base64').toString('utf8');
let user;
try { const j = JSON.parse(raw); user = (Array.isArray(j) ? null : j.user) || null;
  if (!user) { const at = Array.isArray(j) ? j[0] : j.access_token; user = JSON.parse(Buffer.from(at.split('.')[1], 'base64url').toString()); user.app_metadata ??= user.app_metadata; } } catch (e) { console.log('cannot decode', e.message); }
if (user) console.log(JSON.stringify({ email: user.email, app_role: user.app_metadata?.role ?? null, user_role: user.user_metadata?.role ?? null }));
await browser.close();
