// Finds Kins that were deleted from the account, so their leftovers can be cleared out of sync.
// Kindroid gives no "deleted" signal: a deleted Kin simply drops out of every app's Kin list, which looks the same as
// a Kin that isn't ticked in this app's settings. So a Kin counts as gone only when ALL of this holds:
//  - this app's own Kin list loaded (not empty),
//  - every other app that shares sent its own list of attached Kins (an older version without one means "can't tell"),
//  - she is in none of those lists (so a Kin unticked in just one app is never cleared), and
//  - that has been true for at least a day (a Kin list that failed to load, or a Kin just being re-ticked, settles).
// Her people are moved to sync/forgotten.json rather than thrown away, and come back if she ever shows up again.
export const GRACE_MS = 24 * 3600e3;
export const SEEN_FILE = 'sync/gone-seen.json';
export const FORGOTTEN_FILE = 'sync/forgotten.json';
export const CLEARED_FILE = 'sync/cleared.json';

/** Pure. own = ids attached here; items = other apps' items [{id, value}]; ids = every Kin id found in the data.
 *  seen = { id: firstSeenGone ISO }. Returns { gone: [ids], seen } (seen holds only ids that are still unlisted). */
export function findGone({ app, own, items, ids, seen = {}, now = Date.now() }) {
  const ownIds = (Array.isArray(own) ? own : []).map(String).filter(Boolean);
  if (!ownIds.length) return { gone: [], seen: seen || {} };
  const others = (Array.isArray(items) ? items : []).filter((it) => it && it.id !== app && it.value && typeof it.value === 'object');
  if (others.some((it) => !Array.isArray(it.value.kins))) return { gone: [], seen: seen || {} };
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
export function settle({ k, app, own, items, circles, now = Date.now() }) {
  const ids = [...Object.keys(circles || {}), ...items.flatMap((it) => (it.id === app || !it.value?.circles ? [] : Object.keys(it.value.circles)))];
  const seenIn = k.readJson(SEEN_FILE, null);
  const { gone, seen } = findGone({ app, own, items, ids, seen: seenIn && typeof seenIn === 'object' ? seenIn : {}, now });
  if (JSON.stringify(seen) !== JSON.stringify(seenIn || {})) k.writeJson(SEEN_FILE, seen);
  const forgotten = k.readJson(FORGOTTEN_FILE, null) || {};
  let out = circles || {};
  let changed = false;
  // A Kin that was cleared but is attached again gets her people back.
  const back = (Array.isArray(own) ? own : []).filter((id) => forgotten[id]);
  if (back.length) {
    out = { ...out };
    for (const id of back) { if (!out[id]) out[id] = forgotten[id].circle; delete forgotten[id]; }
    changed = true;
  }
  if (gone.length) {
    out = { ...out };
    for (const id of gone) {
      if (out[id]) { forgotten[id] = { at: new Date(now).toISOString(), circle: out[id] }; delete out[id]; changed = true; }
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
  return { circles: out, gone, backCount: back.length };
}

/** Drops the gone Kins' circles from an inbox item list. */
export function dropGone(inbox, gone) {
  if (!gone || !gone.length) return inbox;
  const g = new Set(gone);
  return { ...inbox, items: inbox.items.map((it) => ({ ...it, circles: Object.fromEntries(Object.entries(it.circles || {}).filter(([id]) => !g.has(id))), secrets: (it.secrets || []).filter((s) => !g.has(s.kin)) })) };
}

/** The same as settle for apps whose file calls are async (readJson/writeJson return promises). */
export async function settleAsync({ read, write, ...rest }) {
  const mem = {};
  for (const f of [SEEN_FILE, FORGOTTEN_FILE, CLEARED_FILE]) mem[f] = await read(f, null);
  const dirty = new Set();
  const k = { readJson: (p, d) => (mem[p] ?? d), writeJson: (p, v) => { mem[p] = v; dirty.add(p); } };
  const out = settle({ k, ...rest });
  for (const f of dirty) await write(f, mem[f]);
  return out;
}
