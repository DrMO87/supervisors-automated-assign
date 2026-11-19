// Checks the saved session: opens / headless and prints where it lands.
import { openApp, BASE, sleep } from './rig.mjs';
const { browser, page } = await openApp();
await page.goto(BASE + '/', { waitUntil: 'networkidle2', timeout: 120000 });
await sleep(1500);
console.log('URL', page.url());
await browser.close();
