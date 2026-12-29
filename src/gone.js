// Finds Kins that were deleted from the account, so their leftovers can be cleared out of sync.
// Kindroid gives no "deleted" signal: a deleted Kin simply drops out of every app's Kin list, which looks the same as
// a Kin that isn't ticked in this app's settings. So a Kin counts as gone only when ALL of this holds:
//  - this app's own Kin list loaded (not empty),
//  - every other app that shares sent its own list of attached Kins (an older version without one means "can't tell"),
//  - she is in none of those lists (so a Kin unticked in just one app is never cleared), and
//  - that has been true for at least a day (a Kin list that failed to load, or a Kin just being re-ticked, settles).
// Her people are moved to sync/forgotten.json rather than thrown away. If a Kin with that id is ever attached again,
// the screen asks whether to put them back. (Each app's own files about her, such as logs and storylines, are never touched.)
export const GRACE_MS = 24 * 3600e3;
export const MIN_OTHERS = 4; // the four other sync apps
export const SEEN_FILE = 'sync/gone-seen.json';
export const FORGOTTEN_FILE = 'sync/forgotten.json';
export const CLEARED_FILE = 'sync/cleared.json';
export const OFFER_FILE = 'sync/restore-offer.json'; // Kins seen again that were cleared before: the screen asks whether to put her people back
export const ANSWER_FILE = 'sync/restore-answers.json'; // what Ben chose on the screen: { id: 'yes' | 'no' }

/** Pure. own = ids attached here; items = other apps' items [{id, value}]; ids = every Kin id found in the data.
 *  seen = { id: firstSeenGone ISO }. Returns { gone: [ids], seen } (seen holds only ids that are still unlisted). */
export function findGone({ app, own, items, ids, seen = {}, now = Date.now(), minOthers = MIN_OTHERS }) {
  const ownIds = (Array.isArray(own) ? own : []).map(String).filter(Boolean);
  if (!ownIds.length) return { gone: [], seen: seen || {} };
  const others = (Array.isArray(items) ? items : []).filter((it) => it && it.id !== app && it.value && typeof it.value === 'object');
  // All four other apps must have shared a Kin list lately (items expire on the server after 7 days); otherwise we can't tell.
  if (new Set(others.map((it) => it.id)).size < minOthers || others.some((it) => !Array.isArray(it.value.kins))) return { gone: [], seen: seen || {} };
  const listed = new Set(ownIds);
  for (const it of others) for (const id of it.value.kins) listed.add(String(id));
  const next = {};
  const gone = [];
  for (const id of new Set((ids || []).map(String))) {
    if (!id || id === '-' || listed.has(id)) continue;
    const p = Date.parse((seen || {})[id]);
    const first = Number.isFinite(p) ? p : now;
    next[id] = new Date(first).toISOString();
    if (now - first >= GRACE_MS) gone.push(id);
  }
  return { gone, seen: next };
}

/** Runs the whole step with the app's file helpers. circles = this app's own people by Kin (id -> { kinName, people }).
 *  Returns { circles (cleaned), gone, inboxFilter(ids) }. Writes sync/gone-seen.json, forgotten.json and cleared.json. */
export function settle({ k, app, own, items, circles, localIds = [], now = Date.now(), minOthers = MIN_OTHERS }) {
  const ids = [...localIds, ...Object.keys(circles || {}), ...items.flatMap((it) => (it.id === app || !it.value?.circles ? [] : Object.keys(it.value.circles)))];
  const seenIn = k.readJson(SEEN_FILE, null);
  const { gone, seen } = findGone({ app, own, items, ids, seen: seenIn && typeof seenIn === 'object' ? seenIn : {}, now, minOthers });
  if (JSON.stringify(seen) !== JSON.stringify(seenIn || {})) k.writeJson(SEEN_FILE, seen);
  const forgotten = k.readJson(FORGOTTEN_FILE, null) || {};
  let out = circles || {};
  let changed = false;
  // A Kin that was cleared and shows up attached again is looked up by her Kin id. Nothing comes back by itself: she is
  // offered on the screen (sync/restore-offer.json) and Ben answers yes (her people go back in) or no (left out for good).
  const answers = k.readJson(ANSWER_FILE, null) || {};
  const back = (Array.isArray(own) ? own : []).filter((id) => forgotten[id]);
  const offers = [];
  let restored = 0;
  const restoreIds = [];
  let answered = false;
  for (const id of back) {
    const a = answers[id];
    if (a === 'yes') { out = { ...out }; if (!out[id]) out[id] = forgotten[id].circle; delete forgotten[id]; delete answers[id]; restored++; restoreIds.push(id); changed = true; answered = true; }
    else if (a === 'no') { forgotten[id].declined = true; delete answers[id]; changed = true; answered = true; }
    else if (!forgotten[id].declined) offers.push({ id, name: String(forgotten[id].circle?.kinName || '').slice(0, 60), people: (forgotten[id].circle?.people || []).length, clearedAt: forgotten[id].at });
  }
  if (answered) k.writeJson(ANSWER_FILE, answers);
  const oldOffers = k.readJson(OFFER_FILE, null);
  if (JSON.stringify(oldOffers?.offers || []) !== JSON.stringify(offers)) k.writeJson(OFFER_FILE, { offers });
  if (gone.length) {
    out = { ...out };
    for (const id of gone) {
      if (forgotten[id]) { if (out[id]) { delete out[id]; changed = true; } continue; }
      const name = out[id]?.kinName || items.map((it) => it.value?.circles?.[id]?.kinName).find(Boolean) || '';
      forgotten[id] = { at: new Date(now).toISOString(), circle: out[id] || { kinName: name, people: [] } };
      delete out[id]; changed = true;
    }
  }
  if (changed) k.writeJson(FORGOTTEN_FILE, forgotten);
  if (gone.length) {
    const cl = k.readJson(CLEARED_FILE, null) || {};
    const pending = Array.isArray(cl.pending) ? cl.pending : [];
    const done = Array.isArray(cl.done) ? cl.done : [];
    let add = false;
    for (const id of gone) {
      if (pending.some((p) => p.id === id) || done.includes(id)) continue;
      pending.push({ id, name: String(circles?.[id]?.kinName || forgotten[id]?.circle?.kinName || '').slice(0, 60), at: new Date(now).toISOString() });
      add = true;
    }
    if (add) k.writeJson(CLEARED_FILE, { pending, done });
  }
  const kinNames = Object.fromEntries(Object.entries(forgotten).map(([id, f]) => [id, f.circle?.kinName || '']));
  return { circles: out, gone, backCount: restored, restoreIds, offers, kinNames };
}

/** Drops the gone Kins' circles from an inbox item list. */
export function dropGone(inbox, gone) {
  if (!gone || !gone.length) return inbox;
  const g = new Set(gone);
  return { ...inbox, items: inbox.items.map((it) => ({ ...it, circles: Object.fromEntries(Object.entries(it.circles || {}).filter(([id]) => !g.has(id))), secrets: (it.secrets || []).filter((s) => !g.has(s.kin)) })) };
}

/** The same as settle for apps whose file calls are async (readJson/writeJson return promises). */
export async function settleAsync({ read, write, ...rest }) { // rest may carry minOthers
  const mem = {};
  for (const f of [SEEN_FILE, FORGOTTEN_FILE, CLEARED_FILE]) mem[f] = await read(f, null);
  const dirty = new Set();
  const k = { readJson: (p, d) => (mem[p] ?? d), writeJson: (p, v) => { mem[p] = v; dirty.add(p); } };
  const out = settle({ k, ...rest });
  for (const f of dirty) await write(f, mem[f]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Each app's own data about a cleared Kin (log entries, storylines, secrets, events, settings...) moves out of the
// main files into archive/<id>.json, so the main files stay light as Kins come and go. Nothing is ever deleted:
//  1. the archive is written and read back before anything is removed from the main files,
//  2. a run that stopped half-way is simply run again (the archive is merged with what is still in the main files,
//     the main files win), and
//  3. putting her back merges the archive into the main files, never over newer data, and removes the archive only
//     after the merged files were read back.
// "Leave them out" keeps the archive, untouched.
// spec = { files(id, names) -> [paths], slices: [{ file, mode: 'key' | 'kins' | 'entries' }], ids(mem, names) -> [ids] }
//   key: file is { [kinId]: value }; kins: file is { kins: { [kinId]: value } }; entries: file is an array, entries have kin_id.
export const ARCHIVE_DIR = 'archive';
export const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');
export const archivePath = (id) => `${ARCHIVE_DIR}/${safeId(id)}.json`;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const root = (mem, s, create) => {
  let o = mem[s.file];
  if (s.mode === 'entries') return Array.isArray(o) ? o : create ? (mem[s.file] = []) : null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return create ? (mem[s.file] = {}) : null;
  if (s.mode === 'kins') { if (!o.kins || typeof o.kins !== 'object') { if (!create) return null; o.kins = {}; } return o.kins; }
  return o;
};
const sliceOf = (mem, s, id) => { const r = root(mem, s, false); if (!r) return undefined; return s.mode === 'entries' ? (r.some((e) => e && e.kin_id === id) ? r.filter((e) => e && e.kin_id === id) : undefined) : r[id]; };

/** Every path an archive or restore for these Kins needs to read first. */
export function needPaths(spec, ids, names = []) {
  const out = new Set(spec.slices.map((s) => s.file));
  for (const id of ids) { out.add(archivePath(id)); for (const p of spec.files(id, names)) out.add(p); }
  return [...out];
}

/** Kin ids this app holds data for (so a Kin found only here can still be noticed as gone). */
export function localIds(spec, mem, names = []) {
  const out = new Set(spec.ids ? spec.ids(mem, names) : []);
  for (const s of spec.slices) {
    const r = root(mem, s, false);
    if (!r) continue;
    if (s.mode === 'entries') for (const e of r) { if (e && e.kin_id) out.add(String(e.kin_id)); } else for (const id of Object.keys(r)) out.add(id);
  }
  return [...out];
}

/** What to write, in two steps. step1 = the archive file; step2 = the main files without her. Pure. */
export function planArchive(mem, spec, id, { kinName = '', names = [], now = Date.now() } = {}) {
  const prev = mem[archivePath(id)];
  const files = { ...(prev && prev.files ? prev.files : {}) };
  const slices = (prev && Array.isArray(prev.slices) ? prev.slices : []).map((s) => ({ ...s }));
  const rms = [];
  for (const p of spec.files(id, names)) if (mem[p] !== undefined && mem[p] !== null) { files[p] = clone(mem[p]); rms.push(p); }
  const writes = {};
  for (const s of spec.slices) {
    const v = sliceOf(mem, s, id);
    if (v === undefined) continue;
    const i = slices.findIndex((x) => x.file === s.file);
    if (i >= 0) slices[i].value = clone(v); else slices.push({ file: s.file, mode: s.mode, value: clone(v) });
    const doc = clone(mem[s.file]);
    const r = root({ [s.file]: doc }, s, false);
    if (s.mode === 'entries') writes[s.file] = doc.filter((e) => !(e && e.kin_id === id));
    else { delete r[id]; writes[s.file] = doc; }
  }
  const fresh = rms.length || Object.keys(writes).length;
  if (!fresh && !(prev && prev.status !== 'done')) return null;
  const archive = { v: 1, kinId: id, kinName: kinName || prev?.kinName || '', at: prev?.at || new Date(now).toISOString(), status: 'removing', files, slices };
  return { archive, writes, rms };
}

/** Merges an archive back into the main files. Main data wins; nothing in the main files is overwritten. Pure. */
export function planRestore(mem, archive, names = []) {
  const writes = {};
  const state = { ...mem };
  // A file that could not be read must never be mistaken for a missing one: the directory listing has to agree.
  const unreadable = (p) => (state[p] === undefined || state[p] === null) && names.includes(p);
  for (const [p, v] of Object.entries(archive.files || {})) {
    if (unreadable(p)) throw new Error(`${p} could not be read, nothing was put back`);
    if (state[p] === undefined || state[p] === null) { writes[p] = clone(v); state[p] = writes[p]; }
  }
  for (const s of archive.slices || []) {
    if (unreadable(s.file)) throw new Error(`${s.file} could not be read, nothing was put back`);
    const doc = clone(state[s.file]);
    if (s.mode === 'entries') {
      const cur = Array.isArray(doc) ? doc : [];
      const have = new Set(cur.map((e) => e && e.id));
      const add = (Array.isArray(s.value) ? s.value : []).filter((e) => e && !have.has(e.id));
      if (!add.length && Array.isArray(doc)) continue;
      writes[s.file] = [...cur, ...add].sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    } else {
      const o = doc && typeof doc === 'object' && !Array.isArray(doc) ? doc : {};
      const tgt = s.mode === 'kins' ? (o.kins = o.kins && typeof o.kins === 'object' ? o.kins : {}) : o;
      if (tgt[archive.kinId] !== undefined) continue;
      tgt[archive.kinId] = clone(s.value);
      writes[s.file] = o;
    }
    state[s.file] = writes[s.file];
  }
  return { writes };
}

const parseNames = (out) => String(out || '').split('\n').map((l) => l.split('\t').pop().trim()).filter(Boolean);

/** Synchronous driver (k has readJson, writeJson, removeFile, listNames). Archives each gone Kin, restores each answered yes. */
export function runArchiveSync({ k, spec, gone = [], restore = [], kinNames = {}, now = Date.now() }) {
  const ids = [...new Set([...gone, ...restore])];
  if (!ids.length) return { archived: [], restored: [], problems: [] };
  const names = k.listNames ? k.listNames() : [];
  const mem = {};
  for (const p of needPaths(spec, ids, names)) mem[p] = k.readJson(p, null) ?? undefined;
  const out = { archived: [], restored: [], problems: [] };
  for (const id of gone) {
    try {
      const prev = mem[archivePath(id)];
      if (prev && prev.status === 'done') { const again = planArchive(mem, spec, id, { names, now }); if (!again) continue; }
      const plan = planArchive(mem, spec, id, { kinName: kinNames[id] || '', names, now });
      if (!plan) continue;
      k.writeJson(archivePath(id), plan.archive);
      if (!same(k.readJson(archivePath(id), null), plan.archive)) { out.problems.push(`${id}: archive did not read back`); continue; }
      for (const [p, v] of Object.entries(plan.writes)) { k.writeJson(p, v); mem[p] = v; }
      for (const p of plan.rms) { k.removeFile(p); mem[p] = undefined; }
      plan.archive.status = 'done'; k.writeJson(archivePath(id), plan.archive); mem[archivePath(id)] = plan.archive;
      out.archived.push(id);
    } catch (e) { out.problems.push(`${id}: ${String(e.message || e).slice(0, 80)}`); }
  }
  for (const id of restore) {
    try {
      const arc = mem[archivePath(id)];
      if (!arc) continue;
      if (!names.length) throw new Error('could not list files, nothing was put back');
      const { writes } = planRestore(mem, arc, names);
      for (const [p, v] of Object.entries(writes)) { k.writeJson(p, v); mem[p] = v; }
      let ok = true;
      for (const [p, v] of Object.entries(writes)) if (!same(k.readJson(p, null), v)) ok = false;
      if (!ok) { out.problems.push(`${id}: restore did not read back, archive kept`); continue; }
      k.removeFile(archivePath(id)); mem[archivePath(id)] = undefined;
      out.restored.push(id);
    } catch (e) { out.problems.push(`${id}: ${String(e.message || e).slice(0, 80)}`); }
  }
  return out;
}
export { parseNames };

/** The same for apps whose file calls are async: { read(path, fallback), write(path, value), rm(path), ls() -> text }. */
export async function runArchiveAsync({ store, spec, gone = [], restore = [], kinNames = {}, now = Date.now() }) {
  const ids = [...new Set([...gone, ...restore])];
  if (!ids.length) return { archived: [], restored: [], problems: [] };
  const names = store.ls ? parseNames(await store.ls()) : [];
  const mem = {};
  for (const p of needPaths(spec, ids, names)) mem[p] = (await store.read(p, null)) ?? undefined;
  const out = { archived: [], restored: [], problems: [] };
  for (const id of gone) {
    try {
      const prev = mem[archivePath(id)];
      if (prev && prev.status === 'done' && !planArchive(mem, spec, id, { names, now })) continue;
      const plan = planArchive(mem, spec, id, { kinName: kinNames[id] || '', names, now });
      if (!plan) continue;
      await store.write(archivePath(id), plan.archive);
      if (!same(await store.read(archivePath(id), null), plan.archive)) { out.problems.push(`${id}: archive did not read back`); continue; }
      for (const [p, v] of Object.entries(plan.writes)) { await store.write(p, v); mem[p] = v; }
      for (const p of plan.rms) { await store.rm(p); mem[p] = undefined; }
      plan.archive.status = 'done'; await store.write(archivePath(id), plan.archive); mem[archivePath(id)] = plan.archive;
      out.archived.push(id);
    } catch (e) { out.problems.push(`${id}: ${String(e.message || e).slice(0, 80)}`); }
  }
  for (const id of restore) {
    try {
      const arc = mem[archivePath(id)];
      if (!arc) continue;
      if (!names.length) throw new Error('could not list files, nothing was put back');
      const { writes } = planRestore(mem, arc, names);
      for (const [p, v] of Object.entries(writes)) { await store.write(p, v); mem[p] = v; }
      let ok = true;
      for (const [p, v] of Object.entries(writes)) if (!same(await store.read(p, null), v)) ok = false;
      if (!ok) { out.problems.push(`${id}: restore did not read back, archive kept`); continue; }
      await store.rm(archivePath(id)); mem[archivePath(id)] = undefined;
      out.restored.push(id);
    } catch (e) { out.problems.push(`${id}: ${String(e.message || e).slice(0, 80)}`); }
  }
  return out;
}

/** The Kin ids this app holds data for, read from its own files (sync flavour). */
export function localIdsSync(k, spec) {
  const names = k.listNames ? k.listNames() : [];
  const mem = {};
  for (const s of spec.slices) mem[s.file] = k.readJson(s.file, null) ?? undefined;
  return localIds(spec, mem, names);
}
/** The same for async file calls: store = { read, ls }. */
export async function localIdsAsync(store, spec) {
  const names = store.ls ? parseNames(await store.ls()) : [];
  const mem = {};
  for (const s of spec.slices) mem[s.file] = (await store.read(s.file, null)) ?? undefined;
  return localIds(spec, mem, names);
}
