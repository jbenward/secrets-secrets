// The run side of the app log (see screen/lib/synclog.js for the file and what a line may hold). Lines are kept
// in memory while a run works and written to sync/log.json in one go: when 20 are waiting, and when the run ends.
// Keep this file identical in every app. kin.js hands it every `kin` command so asks, tells, chats and saves are logged
// without each call site doing it; main.js adds the few lines only it can say (a run starting, a Kin finishing).
import { makeLine, addLines, cov, LOG_FILE } from '../screen/lib/synclog.js';

let buf = [];
let runner = null; // (args, input) => stdout text, throws on failure; set by the app's kin.js
let hooked = false;
let flushing = false;
const names = new Map();
let loader = null; // () => void that fills the names (the app's listKins), tried once when a name is missing
let tried = false;

export { cov };
export const setRunner = (fn) => { runner = fn; };
export const setNameLoader = (fn) => { loader = fn; };
export const setKinNames = (list) => { for (const k of Array.isArray(list) ? list : []) if (k && k.id) names.set(String(k.id), String(k.name || k.id)); };
export const knowsKins = () => names.size > 0;
export const nameOf = (id) => (id ? names.get(String(id)) || '' : '');

/** Writes what is waiting to sync/log.json. Never throws. */
export function flush() {
  if (!buf.length || !runner || flushing) return;
  flushing = true;
  const pending = buf;
  buf = [];
  try {
    if (!tried && loader && pending.some((l) => l.kin && !names.has(l.kin))) { tried = true; try { loader(); } catch { /* ids will do */ } }
    const lines = pending.map((l) => makeLine(l.t, { kin: l.kin ? nameOf(l.kin) || '' : '', bad: l.bad, hid: l.hid, at: l.at })).filter(Boolean);
    let cur = null;
    try { cur = JSON.parse(runner(['files', 'get', LOG_FILE]) || 'null'); } catch { /* no log yet */ }
    runner(['files', 'put', LOG_FILE], JSON.stringify(addLines(cur, lines)));
  } catch { /* the log is a courtesy */ } finally { flushing = false; }
}

/** One line for the log. `kin` is the Kin's id when the line is about her alone (leave it out for lines about several).
 *  `hid: true` marks a line about something hidden or secret: write it in full and wrap names and text in cov(...), and the screen covers them. */
export function log(text, { kin, bad = false, hid = false } = {}) {
  try {
    const l = makeLine(text, { bad, hid });
    if (!l) return;
    if (kin) l.kin = String(kin); // her id for now; the name goes in when the lines are written
    buf.push(l);
    if (!hooked) { hooked = true; process.on('exit', flush); }
    if (buf.length >= 20) flush();
  } catch { /* never stop a run for the log */ }
}

// Files that hold something hidden or secret: saving one is logged in full, marked as hidden.
const PRIVATE = /hidden|secret|clue|surpris|look|snoop|private|feel|affair|cast|recap|reply|rel-/i;
const kinOf = (args) => { const i = args.indexOf('--kin'); return i >= 0 ? args[i + 1] : ''; };
const kb = (n) => `${n} char${n === 1 ? '' : 's'}`;
const secs = (ms) => (ms >= 1500 ? `, ${Math.round(ms / 1000)}s` : '');
const savedAs = (path) => String(path).replace(/[^A-Za-z0-9._/-]/g, '_').slice(0, 80);
const hidPath = (path) => PRIVATE.test(String(path));

/** Describes one finished `kin` command: what it was and how big, never what was in it. Failures are marked as problems. */
export function noteCall(args, { ms = 0, out = '', err = null, allowFail = false } = {}) {
  try {
    const [cmd, a1, a2] = args.map(String);
    const kin = kinOf(args);
    if (err) {
      if (allowFail || cmd === 'end' || (cmd === 'files' && a1 === 'get')) return;
      const why = tidyErr(err);
      return log(`${cmd === 'files' ? `files ${a1}` : cmd} failed${why ? `: ${why}` : ''}`, { kin, bad: true });
    }
    if (cmd === 'kins' || cmd === 'end' || (cmd === 'files' && !['put', 'rm'].includes(a1))) return;
    if (cmd === 'ask') return log(`Asked a question (${kb(a1.length)}); answer ${kb(String(out).trim().length)}${secs(ms)}`, { kin });
    if (cmd === 'tell') return log(args.includes('--ttl') && args[args.indexOf('--ttl') + 1] === '0' ? 'Took back something the Kin was told' : `Told something (${kb(a1.length)})`, { kin });
    if (cmd === 'chat') return log(`Read recent chat (${kb(String(out).length)})`, { kin });
    if (cmd === 'files' && a1 === 'put') return a2 === LOG_FILE ? undefined : log(`Saved ${savedAs(a2)}`, { hid: hidPath(a2) });
    if (cmd === 'files' && a1 === 'rm') return log(`Deleted ${savedAs(a2)}`, { hid: hidPath(a2) });
    if (cmd === 'picture') return log('Asked for a picture', { kin });
    return log(`Ran ${cmd}`, { kin });
  } catch { /* never stop a run for the log */ }
}

const tidyErr = (e) => String(e?.message || e).replace(/\s+/g, ' ').trim().slice(0, 100);

/** Lines about Kins that left the account or came back: who was cleared, whose data moved to the backup, whose was put back,
 *  who is waiting for your answer, and anything that went wrong. `st` is what settle() returned, `moved` what the archive step returned. */
export function logArchive(st = {}, moved = {}) {
  try {
    const nm = st.kinNames || {};
    for (const id of [...(st.gone || []), ...(moved.archived || []), ...(moved.restored || [])]) if (nm[id]) setKinNames([{ id, name: nm[id] }]);
    for (const id of st.gone || []) log('No longer on the account: her people leave sync and her own data goes to the backup', { kin: id });
    for (const id of moved.archived || []) log('Her own data was moved to the backup (archive file), nothing deleted', { kin: id });
    for (const id of moved.restored || []) log('Her data was put back from the backup', { kin: id });
    for (const o of st.offers || []) log(`Back on the account after being cleared: waiting for your answer on putting her people back (${Number(o.people) || 0} people)`, { kin: o.id });
    for (const p of moved.problems || []) log(`Backup problem: ${p}`, { bad: true });
  } catch { /* never stop a run for the log */ }
}
