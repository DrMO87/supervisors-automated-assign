// Opens a visible Edge window on the login page with the capture profile. Sign in by hand, then close the window.
import { openApp, BASE } from './rig.mjs';
const { browser, page } = await openApp({ headless: false });
await page.goto(BASE + '/login');
console.log('Sign in in the Edge window, then close it.');
await new Promise((r) => browser.on('disconnected', r));
console.log('Profile saved.');
