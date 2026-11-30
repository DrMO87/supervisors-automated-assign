import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { SolverModel, SolverResult } from './types';

// Runs the Dr. Mo Optimization engine as a local Python process (optimizer/solve.py).
// LOCAL VERSION ONLY: serverless hosts such as Vercel cannot run it, so it reports itself as not supported there.

const OPT_DIR = path.join(process.cwd(), 'optimizer');
const SOLVER = path.join(OPT_DIR, 'solve.py');

export const isServerless = () => !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION);
export const optimizerSupported = () => !isServerless();
export const optimizerMaxSeconds = () => 900;

const venvPython = () => (process.platform === 'win32'
  ? path.join(OPT_DIR, '.venv', 'Scripts', 'python.exe')
  : path.join(OPT_DIR, '.venv', 'bin', 'python'));

function exec(cmd: string, args: string[], timeoutMs = 20000): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true });
    } catch {
      return resolve({ ok: false, out: '' });
    }
    const timer = setTimeout(() => { if (!done) { done = true; child.kill(); resolve({ ok: false, out }); } }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => { if (!done) { done = true; clearTimeout(timer); resolve({ ok: false, out }); } });
    child.on('close', (code) => { if (!done) { done = true; clearTimeout(timer); resolve({ ok: code === 0, out }); } });
    child.stdin.end();
  });
}

let cachedPython: string | null = null;

/** First Python that can import the engine: OPTIMIZER_PYTHON, the project's own .venv, then the system pythons */
async function findPython(): Promise<string | null> {
  const candidates = [process.env.OPTIMIZER_PYTHON, fs.existsSync(venvPython()) ? venvPython() : null, 'python', 'python3', 'py']
    .filter(Boolean) as string[];
  if (cachedPython) candidates.unshift(cachedPython);
  for (const cmd of candidates) {
    const r = await exec(cmd, ['-c', 'import ortools; print(ortools.__version__)']);
    if (r.ok && r.out.trim()) {
      cachedPython = cmd;
      return cmd;
    }
  }
  cachedPython = null;
  return null;
}

export interface OptimizerStatus {
  supported: boolean;
  available: boolean;
  reason?: string;
}

export async function optimizerStatus(): Promise<OptimizerStatus> {
  if (!optimizerSupported()) {
    return { supported: false, available: false, reason: 'Dr. Mo Optimization is available in the local version of the app only.' };
  }
  if (!fs.existsSync(SOLVER)) {
    return { supported: true, available: false, reason: 'The optimization engine files were not found on this computer.' };
  }
  const py = await findPython();
  if (!py) {
    return { supported: true, available: false, reason: 'The optimization engine is not set up on this computer yet.' };
  }
  return { supported: true, available: true };
}

/** Runs the solver. `handle.kill()` stops it early (the request was cancelled). */
export async function runSolver(model: SolverModel, handle: { kill?: () => void } = {}): Promise<SolverResult> {
  const py = await findPython();
  if (!py) throw new Error('The optimization engine is not set up on this computer yet (see optimizer/README.md).');

  const r = await new Promise<{ ok: boolean; out: string; err: string }>((resolve) => {
    let out = '';
    let err = '';
    let done = false;
    const child = spawn(py, [SOLVER], { windowsHide: true });
    handle.kill = () => { if (!done) child.kill(); };
    const timer = setTimeout(() => { if (!done) child.kill(); }, (model.timeLimit + 90) * 1000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { done = true; clearTimeout(timer); resolve({ ok: false, out, err: e.message }); });
    child.on('close', (code) => { done = true; clearTimeout(timer); resolve({ ok: code === 0, out, err }); });
    child.stdin.on('error', () => { /* the process ended early; the close handler reports it */ });
    child.stdin.end(JSON.stringify(model));
  });

  if (!r.ok) {
    const tail = String(r.err).trim().split('\n').slice(-3).join(' ');
    throw new Error(`The optimization run failed${tail ? `: ${tail}` : ''}`);
  }
  try {
    return JSON.parse(r.out) as SolverResult;
  } catch {
    throw new Error('The optimization engine returned an unreadable result.');
  }
}
