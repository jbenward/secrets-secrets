// The user's aliases (the characters they chat as), shared by every app that uses this format.
// Pure functions only. Each app keeps its own copy of the list (so it works alone, including a copy
// installed from the App Library) and syncs it with the shared folder file ALIAS_FILE when it can.
// Keep this file identical in every app that uses it.

export const ALIAS_FORMAT = 'kin-aliases';
export const ALIAS_FILE = 'shared/kin-aliases.json';

function newId() {
  return `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function newAlias(name = '', now = new Date().toISOString()) {
  return { id: newId(), name: String(name).slice(0, 60), fullName: '', aka: '', note: '', updatedAt: now };
}

export function normalizeAlias(a) {
  if (!a || !a.id) return null;
  const out = {
    id: String(a.id),
    name: String(a.name || '').slice(0, 60),
    fullName: String(a.fullName || '').slice(0, 80), // the alias name in Kindroid, e.g. "Ben Ward"
    aka: String(a.aka || '').slice(0, 100), // other names the Kin may use, e.g. "Mr. Ward"
    note: String(a.note || '').slice(0, 200),
    updatedAt: a.updatedAt || '1970-01-01T00:00:00.000Z',
  };
  if (a.deleted === true) out.deleted = true;
  return out;
}

// Accepts the file's JSON (object or text) or a bare list.
export function readAliasFile(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  const list = Array.isArray(v) ? v : Array.isArray(v?.aliases) ? v.aliases : [];
  return list.map(normalizeAlias).filter(Boolean);
}

export function aliasFile(list) {
  return { format: ALIAS_FORMAT, version: 1, aliases: list };
}

export const liveAliases = (list) => list.filter((a) => !a.deleted);

const lower = (s) => String(s || '').trim().toLowerCase();

// Merge any number of copies of the list. Per id the newest edit wins (a deletion is an edit).
// Two live aliases with the same name are one person: the smaller id is kept, and idMap says which
// ids were folded into which so the caller can repoint its own data.
export function mergeAliases(...lists) {
  const byId = new Map();
  for (const a of lists.flat().map(normalizeAlias).filter(Boolean)) {
    const cur = byId.get(a.id);
    if (!cur || Date.parse(a.updatedAt) > Date.parse(cur.updatedAt)) byId.set(a.id, a);
  }
  const idMap = {};
  const byName = new Map();
  for (const a of [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : 1))) {
    if (a.deleted || !lower(a.name)) continue;
    const keep = byName.get(lower(a.name));
    if (keep) { idMap[a.id] = keep.id; byId.delete(a.id); } else byName.set(lower(a.name), a);
  }
  const aliases = [...byId.values()].sort((x, y) => (x.deleted ? 1 : 0) - (y.deleted ? 1 : 0) || lower(x.name).localeCompare(lower(y.name)));
  return { aliases, idMap };
}

// Same content, ignoring order: used to decide whether a copy needs writing.
export function sameAliases(a, b) {
  const key = (l) => JSON.stringify([...l].sort((x, y) => (x.id < y.id ? -1 : 1)));
  return key(a) === key(b);
}

// How the Kin is told who this is: "Ben (also called Mr. Ward, her husband)". The Kindroid name
// and the other names let the Kin connect "Mr. Ward" with the alias it knows as "Ben Ward".
export function aliasDescription(a) {
  const parts = [];
  if (a.fullName && lower(a.fullName) !== lower(a.name)) parts.push(`called ${a.fullName} in Kindroid`);
  if (a.aka) parts.push(`also called ${a.aka}`);
  if (a.note) parts.push(a.note);
  return { name: a.name, extra: parts.join('; ') };
}
