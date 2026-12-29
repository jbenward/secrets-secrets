// What this app shares with the others through the sync server, and what it takes in. Pure functions: the app
// reads and writes its own files (the apps keep them differently) and passes the data in and out.
// Policy: people are added, and an edit that is newer wins (the same rule as Copy and Paste between apps). When an
// incoming edit replaces a person, the old version is kept in sync/replaced.json, so nothing is lost silently.
// People are never deleted by sync. An alias deleted on purpose in one app is deleted everywhere (it carries a mark).
import { syncOn, globalOn, normalizeSharing } from '../screen/lib/sharing.js';
import { FORMAT, normalizeCircles, normalizeSecret } from '../screen/lib/transfer.js';
import { readAliasFile } from '../screen/lib/aliases.js';

export const KIND = 'transfer'; // one item per app, id = app name: apps never overwrite each other's item

/** What this app puts on the server: its aliases (if sharing is on for all Kins), and the people of Kins that share. */
// Feelings (a one-word label per person from Intimacy Tracker) only travel when "Also sync private story details" is ticked.
const feelOk = (sharing) => normalizeSharing(sharing).extras === true;
const noFeel = (c) => ({ ...c, people: (c.people || []).map((p) => ({ ...p, feel: '' })) });

export function buildPayload({ app, aliases = [], circles = {}, secrets = [], kins = [], sharing, now = new Date().toISOString() }) {
  const all = normalizeCircles(circles);
  const out = {};
  for (const [kid, c] of Object.entries(all)) if (syncOn(sharing, kid)) out[kid] = feelOk(sharing) ? c : noFeel(c);
  const sec = secrets.map(normalizeSecret).filter((x) => x && syncOn(sharing, x.kin));
  return { format: FORMAT, version: 1, from: app, at: now, aliases: globalOn(sharing) ? readAliasFile(aliases) : [], circles: out, secrets: sec, kins: kins.map((x) => String(x.id ?? x)).filter(Boolean) }; // which Kins this app is attached to, so a deleted Kin can be told from an unticked one
}

/** Other apps' items turned into a list the screen applies with its normal import. Only Kins that share are let in. */
export function buildInbox({ app, items, sharing, now = new Date().toISOString() }) {
  const list = [];
  for (const it of items) {
    if (!it || it.id === app || !it.value || it.value.format !== FORMAT || Number(it.value.version) > 1) continue;
    const v = it.value;
    const circles = {};
    for (const [kid, c] of Object.entries(normalizeCircles(v.circles))) if (syncOn(sharing, kid)) circles[kid] = feelOk(sharing) ? c : noFeel(c);
    list.push({
      from: String(it.id).slice(0, 40), at: String(v.at || ''),
      aliases: globalOn(sharing) ? readAliasFile(v.aliases) : [],
      circles,
      secrets: (Array.isArray(v.secrets) ? v.secrets : []).map(normalizeSecret).filter((x) => x && syncOn(sharing, x.kin)),
    });
  }
  return { at: now, items: list };
}

/** A signature of an inbox item, so the screen applies each update once. */
export const inboxStamp = (it) => `${it.from}@${it.at}`;

/** Remember what an edit replaced. history is a list, newest first, kept to the last 50. */
export function keepReplaced(history, replaced, now = new Date().toISOString()) {
  return [...replaced.map((r) => ({ ...r, at: now })), ...(Array.isArray(history) ? history : [])].slice(0, 50);
}

export { replacedBy } from '../screen/lib/syncpanel.js';
export { normalizeSharing };
