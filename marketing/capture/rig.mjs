// Capture rig for Session Master (Next.js, Supabase auth). Uses a persistent Edge profile in ./.profile:
// run `node login.mjs` once, sign in by hand in the window, close it. Captures then reuse that session.
// READ-ONLY: the scripts only navigate, scroll, open views and take screenshots. Nothing is saved.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const BASE = process.env.APP_URL || 'http://localhost:3000';
// CAPTURE_PROFILE=control / reports keeps a separate signed-in profile per role account
export const PROFILE = path.resolve(import.meta.dirname, process.env.CAPTURE_PROFILE ? `.profile_${process.env.CAPTURE_PROFILE}` : '.profile');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Names to blur: filled by names.mjs from the app's own staff list (blur_names.json). */
const NAMES = fs.existsSync(path.join(import.meta.dirname, 'blur_names.json'))
  ? JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'blur_names.json'), 'utf8')) : [];

/* Runs in the page: wraps every text node that contains a staff name / e-mail / title in a blurred span. */
function blurPass(names) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = names.filter((n) => n && n.length >= 4).sort((a, b) => b.length - a.length).map(esc);
  // The UI is English, so any Arabic run on screen is a person's name (e.g. «د / ...»).
  parts.push('[\\w.+-]+@[\\w-]+\\.[\\w.]+', '\\b(?:Dr|Prof|Mr|Mrs|Ms)\\.\\s*[A-Z][\\w\'-]+(?:\\s+[A-Z][\\w\'-]+){0,3}', '[\\u0600-\\u06FF][\\u0600-\\u06FF\\s/.\\-]*[\\u0600-\\u06FF]|[\\u0600-\\u06FF]');
  const re = new RegExp(parts.join('|'), 'gi');
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest('script,style,.__blur')) continue;
    re.lastIndex = 0;
    if (re.test(n.nodeValue)) hits.push(n);
  }
  for (const n of hits) {
    const frag = document.createDocumentFragment(); let last = 0; const v = n.nodeValue; re.lastIndex = 0;
    for (let m = re.exec(v); m; m = re.exec(v)) {
      if (m.index > last) frag.append(v.slice(last, m.index));
      const s = document.createElement('span'); s.className = '__blur'; s.textContent = m[0];
      s.style.cssText = 'filter:blur(6px);'; frag.append(s); last = m.index + m[0].length;
      if (!m[0].length) re.lastIndex++;
    }
    if (last < v.length) frag.append(v.slice(last));
    const parent = n.parentElement;
    n.replaceWith(frag);
    // gradient text (background-clip:text) ignores a child's filter: blur the clipped element itself
    for (let el = parent; el && el !== document.body; el = el.parentElement) {
      if (getComputedStyle(el).webkitBackgroundClip === 'text' || getComputedStyle(el).backgroundClip === 'text') { el.style.filter = 'blur(10px)'; break; }
    }
  }
  for (const el of document.querySelectorAll('input, select, textarea')) {
    const val = (el.value || '') + ' ' + (el.selectedOptions ? [...el.selectedOptions].map((o) => o.text).join(' ') : '');
    re.lastIndex = 0;
    if (re.test(val)) el.style.filter = 'blur(6px)';
  }
  return hits.length;
}

export async function openApp({ width = 1920, height = 1080, scale = 2, headless = true } = {}) {
  const browser = await puppeteer.launch({ executablePath: EDGE, headless, userDataDir: PROFILE,
    defaultViewport: headless ? { width, height, deviceScaleFactor: scale } : null,
    args: [`--window-size=${width},${height}`, '--lang=en-US', '--hide-scrollbars', '--force-color-profile=srgb'] });
  const page = (await browser.pages())[0] || await browser.newPage();
  page.on('pageerror', (e) => console.warn('[page error]', e.message));
  page.on('dialog', (d) => d.dismiss());   // never confirm anything
  return { browser, page };
}

export async function go(page, route, { wait = 2500 } = {}) {
  await page.goto(BASE + route, { waitUntil: 'networkidle2', timeout: 120000 });
  await page.addStyleTag({ content: '::-webkit-scrollbar{display:none!important} *{scrollbar-width:none!important;caret-color:transparent!important} nextjs-portal{display:none!important}' });
  await sleep(wait);
  if (page.url().includes('/login')) throw new Error('Not signed in: run node login.mjs first');
}

export async function blur(page) { return page.evaluate(blurPass, NAMES); }

export async function still(page, file, opts = {}) {
  await blur(page);
  await sleep(200);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, type: 'png', ...opts });
  console.log('saved', file);
}

/* Click the first visible element whose text contains `text` (navigation/tabs only). */
export async function clickText(page, text, sel = 'button, a, [role=tab], label') {
  const ok = await page.evaluate((text, sel) => {
    const els = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null && e.textContent.replace(/\s+/g, ' ').includes(text));
    els.sort((a, b) => a.textContent.length - b.textContent.length);
    if (!els[0]) return false;
    els[0].scrollIntoView({ block: 'center' }); els[0].click(); return true;
  }, text, sel);
  if (!ok) throw new Error(`clickText: "${text}" not found`);
  await sleep(600);
}
