// The network part of syncing with the kin-sync server (https://github.com/jbenward/kin-sync). Everything is
// scrambled with the person's sync key before it leaves, so the server never sees what is inside.
// A short child process does the request (sync-child.mjs), so callers can be sync or async.
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

export const SYNC_HOST = 'kin-sync.kinapps-sync.workers.dev';
export const KEY_FILE = 'sync/key.json';
const CHILD = fileURLToPath(new URL('./sync-child.mjs', import.meta.url));
const VERSION = (() => { try { return String(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || ''); } catch { return ''; } })();
// KIN_SYNC_SRC is 'user' when a person started this run (a button), otherwise it was scheduled. The server only
// counts the two apart, so its traffic-by-hour chart shows when people are really active.
const body = (req) => JSON.stringify({ ver: VERSION, src: process.env.KIN_SYNC_SRC === 'user' ? 'user' : 'auto', base: process.env.KIN_SYNC_URL || `https://${SYNC_HOST}`, ...req });
let logger = null;
/** The app's main.js sets this once so every server call leaves a line in the sync log (screen/lib/synclog.js). */
export const setSyncLogger = (fn) => { logger = fn; };
const note = (t) => { try { const r = logger && t ? logger(String(t)) : null; if (r && r.catch) r.catch(() => {}); } catch { /* a log must never stop a run */ } };
const why = (e) => `Could not run the sync helper: ${String(e?.message || e).split('\n')[0].slice(0, 80)}`;
const opts = { encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 };

/** The key text in the key file's JSON, or null. (Reading the file is the app's job.) */
export const keyFrom = (raw) => (raw && typeof raw.key === 'string' ? raw.key : null);

export function putSync(key, app, kinId, kind, id, value) {
  try { const r = JSON.parse(execFileSync(process.execPath, [CHILD], { ...opts, input: body({ op: 'put', key, app, kinId, kind, id, value }) })); note(r.log); return r.ok === true; } catch (e) { note(why(e)); return false; }
}
export function listSync(key, app, kinId, kind) {
  try { const r = JSON.parse(execFileSync(process.execPath, [CHILD], { ...opts, input: body({ op: 'list', key, app, kinId, kind }) })); note(r.log); return Array.isArray(r.items) ? r.items : []; } catch (e) { note(why(e)); return []; }
}
function viaChild(req) {
  return new Promise((resolve, reject) => {
    const c = execFile(process.execPath, [CHILD], opts, (err, out) => (err ? reject(err) : resolve(out)));
    c.stdin.end(body(req));
  });
}
export async function putAsync(key, app, kinId, kind, id, value) {
  try { const r = JSON.parse(await viaChild({ op: 'put', key, app, kinId, kind, id, value })); note(r.log); return r.ok === true; } catch (e) { note(why(e)); return false; }
}
export async function listAsync(key, app, kinId, kind) {
  try { const r = JSON.parse(await viaChild({ op: 'list', key, app, kinId, kind })); note(r.log); return Array.isArray(r.items) ? r.items : []; } catch (e) { note(why(e)); return []; }
}
