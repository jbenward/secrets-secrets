// Small wrapper around the `kin` command that Kindroid provides inside every run.
// Everything here shells out to `kin`; nothing talks to the network directly.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KIN_BIN = process.env.KIN_BIN || 'kin';

export function run(args, input) {
  return new Promise((resolve) => {
    const child = spawn(KIN_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => resolve({ code: 127, stdout, stderr: String(err) }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    if (input != null) child.stdin.end(input);
    else child.stdin.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function kin(args, input) {
  let r = await run(args, input);
  if (r.code === 75) { // rate limited for a moment: wait once and try again
    await sleep(1500);
    r = await run(args, input);
  }
  if (r.code !== 0) {
    const err = new Error((r.stderr || r.stdout || `kin ${args[0]} exited ${r.code}`).trim());
    err.code = r.code;
    throw err;
  }
  return r.stdout.trim();
}

export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

// ---------- program files ----------
export async function getJSON(path, fallback) {
  const r = await run(['files', 'get', path]);
  if (r.code !== 0) return fallback; // `get` fails for a file that is not there yet
  try { return JSON.parse(r.stdout); } catch { return fallback; }
}

export async function putJSON(path, value) {
  const body = JSON.stringify(value, null, 1);
  let r = await run(['files', 'put', path], body);
  if (r.code === 75) { await sleep(1500); r = await run(['files', 'put', path], body); }
  if (r.code === 0) return;
  // Some versions of `kin files put` take a local file instead of stdin.
  const dir = await mkdtemp(join(tmpdir(), 'kinput-'));
  const file = join(dir, 'body.json');
  await writeFile(file, body);
  await kin(['files', 'put', path, file]);
}

// ---------- the Kin ----------
export async function kins() {
  const out = await kin(['kins', '--json']).catch(() => kin(['kins']));
  try {
    const data = JSON.parse(out);
    const list = Array.isArray(data) ? data : (data.kins || []);
    return list.map((k) => ({ id: String(k.id), name: k.name || String(k.id) }));
  } catch {
    return out.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [id, ...rest] = l.split(/\s+/);
      return { id, name: rest.join(' ') || id };
    });
  }
}

export async function resolveKin(input) {
  const wanted = input.kin_id || input.kin;
  const list = await kins();
  if (wanted) return list.find((k) => k.id === String(wanted)) || { id: String(wanted), name: '' };
  if (!list.length) throw new Error('No Kin is attached to this app yet.');
  return list[0];
}

export async function ask(question, kinId) {
  const args = ['ask', question];
  if (kinId) args.push('--kin', kinId);
  const answer = await kin(args);
  if (!answer) throw new Error('The Kin gave no answer.');
  return answer;
}

export async function tell(text, { key, ttl, reachOut, kinId } = {}) {
  const args = ['tell', text.slice(0, 1000)];
  if (key) args.push('--key', key.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40));
  if (ttl != null) args.push('--ttl', String(ttl));
  if (reachOut) args.push('--reach-out', reachOut);
  if (kinId) args.push('--kin', kinId);
  return kin(args);
}

// Takes back what was told under a key (a tell with ttl 0). A key that was never used is fine.
export async function retire(key, kinId) {
  const args = ['tell', '--key', key.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40), '--ttl', '0'];
  if (kinId) args.push('--kin', kinId);
  try { await kin(args); } catch { /* nothing to take back */ }
}

// Recent chat lines. The exact JSON shape is read defensively.
export async function chat(days, kinId) {
  const args = ['chat', '--days', String(days)];
  if (kinId) args.push('--kin', kinId);
  const out = await kin(args);
  try {
    const data = JSON.parse(out);
    if (Array.isArray(data)) return data;
    return data.messages || data.lines || data.chat || [];
  } catch {
    return out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
}

export function lineTime(line) {
  const t = line.at || line.time || line.ts || line.timestamp || line.created_at || line.date;
  const ms = typeof t === 'number' ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}

// ---------- ending ----------
export async function end(message, { next } = {}) {
  await run(next ? ['end', '--next', next, String(message).slice(0, 4000)] : ['end', String(message).slice(0, 4000)]);
  process.exit(0);
}

export async function fail(message) {
  await run(['end', '--failed', String(message).slice(0, 4000)]);
  process.exit(0);
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
