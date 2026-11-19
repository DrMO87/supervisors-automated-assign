// HeyGen REST helper for the promo (no Windows CLI exists yet). The key comes from HEYGEN_API_KEY only; never stored in the project.
// node tools/heygen.mjs voices [query]              -> public Arabic voices
// node tools/heygen.mjs tts <voice_id> <outDir> [boost]  -> every line of tools/lines.json as <id>.wav
// node tools/heygen.mjs music "<query>" <outDir> [n] -> download the n best matching tracks
import fs from 'node:fs';
import path from 'node:path';

const KEY = process.env.HEYGEN_API_KEY;
if (!KEY) { console.error('HEYGEN_API_KEY is not set'); process.exit(1); }
const API = 'https://api.heygen.com';
const H = { 'x-api-key': KEY, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(url, opt = {}, tries = 5) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...opt, headers: H });
    if (r.status === 429 && i < tries) { await sleep(2000 * 2 ** i); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 400)}`);
    return j;
  }
}
async function download(url, file) {
  const r = await fetch(url); if (!r.ok) throw new Error(`download ${r.status}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

const [cmd, a, b, c] = process.argv.slice(2);
if (cmd === 'voices') {
  let token = null, all = [];
  do {
    const q = new URLSearchParams({ type: 'public', language: process.env.VOICE_LANG || 'ar', limit: '100' }); if (a) q.set('query', a); if (token) q.set('token', token);
    if (process.env.VOICE_GENDER) q.set('gender', process.env.VOICE_GENDER);
    const j = await call(`${API}/v3/models/audio/voices?${q}`); all.push(...j.data); token = j.has_more ? j.next_token : null;
  } while (token && all.length < 400);
  for (const v of all) console.log([v.voice_id, v.name, v.gender, v.mode, v.language].join(' | '));
  console.log('total', all.length);
} else if (cmd === 'tts') {
  const lines = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, process.env.LINES_FILE || 'lines.json'), 'utf8').replace(/^﻿/, ''));
  fs.mkdirSync(b, { recursive: true });
  const only = process.env.LINES_ONLY ? process.env.LINES_ONLY.split(',') : null;
  for (const [id, text] of Object.entries(lines)) {
    if (only && !only.includes(id)) continue;
    const body = { model: process.env.TTS_MODEL || 'heygen-voice-1-turbo-free', voice_id: a, text, language: process.env.TTS_LANG || 'ar', expressiveness_boost: c ? parseFloat(c) : 1.0 };
    let j; try { j = await call(`${API}/v3/models/audio/tts`, { method: 'POST', body: JSON.stringify(body) }); }
    catch (e) { if (!String(e).includes('model')) throw e; body.model = 'heygen-voice-1-turbo'; j = await call(`${API}/v3/models/audio/tts`, { method: 'POST', body: JSON.stringify(body) }); }
    await download(j.data.audio_url, path.join(b, `${id}.wav`));
    console.log(id, j.data.duration?.toFixed?.(2) ?? j.data.duration, body.model);
  }
} else if (cmd === 'music') {
  const q = new URLSearchParams({ query: a, type: 'music', limit: String(c || 3), min_score: '0.3' });
  const j = await call(`${API}/v3/audio/sounds?${q}`); fs.mkdirSync(b, { recursive: true });
  for (const [i, t] of j.data.entries()) {
    const ext = new URL(t.audio_url).pathname.endsWith('.mp3') ? 'mp3' : 'wav', f = path.join(b, `music_${i + 1}.${ext}`);
    await download(t.audio_url, f); console.log(f, '|', t.name, '|', t.duration, 's | score', t.score?.toFixed?.(2), '|', t.description?.slice(0, 120));
  }
} else console.error('usage: voices | tts | music');
