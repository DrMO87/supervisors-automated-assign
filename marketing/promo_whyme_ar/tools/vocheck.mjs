// Transcribe each voice line (whisper small, Arabic) and write a side-by-side report:
// expected text, heard words with times. Usage: node tools/vocheck.mjs [ids...]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const P = path.resolve(import.meta.dirname, '..');
const CLI = 'C:/Users/DrMO87/.claude/skills/hyperframes/scripts/plugin-cli.mjs';
const lines = JSON.parse(fs.readFileSync(path.join(P, 'tools', 'lines_ar.json'), 'utf8').replace(/^\uFEFF/, ''));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(lines);
const tmp = path.join(P, '.vocheck'); fs.mkdirSync(tmp, { recursive: true });
const out = [];
for (const id of ids) {
  const src = path.join(P, 'assets', 'vo', `${id}.wav`);
  if (!fs.existsSync(src)) continue;
  const d = path.join(tmp, id); fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(src, path.join(d, `${id}.wav`));
  try { execFileSync('node', [CLI, 'transcribe', path.join(d, `${id}.wav`), '--language', 'ar', '--model', 'small'], { stdio: 'ignore' }); } catch {}
  const tx = JSON.parse(fs.readFileSync(path.join(d, 'transcript.json'), 'utf8'));
  const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).toString());
  out.push(`## ${id}  (${dur.toFixed(2)} s, expected ${lines[id.split('_')[0]].split(/\s+/).length} words)\nEXPECTED: ${lines[id.split('_')[0]]}\nHEARD:    ${tx.map((w) => `${w.text}[${w.end.toFixed(2)}]`).join(' ')}\n`);
}
fs.writeFileSync(path.join(P, 'tools', 'vocheck.md'), out.join('\n'));
console.log('wrote tools/vocheck.md for', ids.join(','));
