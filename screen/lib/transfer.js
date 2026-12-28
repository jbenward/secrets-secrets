// Moves the user's aliases and the people in their Kins' lives between Kin apps with one copy and one paste.
// Pure functions plus two small clipboard helpers. Keep this file (and aliases.js) identical in every app.
import { readAliasFile } from './aliases.js';

export const FORMAT = 'kin-apps-transfer';
export const BEGIN = '=====BEGIN KIN-APPS-TRANSFER=====';
export const END = '=====END KIN-APPS-TRANSFER=====';

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const str = (v, n) => String(v ?? '').slice(0, n);
const EPOCH = '1970-01-01T00:00:00.000Z';

// One person (or pet) in a Kin's life, as The Other Life of a Kin keeps them.
export function normalizePerson(p) {
  if (!p || !String(p.name || '').trim()) return null;
  return {
    id: str(p.id || '', 60),
    name: str(p.name, 60).trim(),
    relation: str(p.relation, 120),
    rel: str(p.rel, 40), // who they are to the Kin, a label from Intimacy Tracker's Relations list (sent as plain text)
    feel: str(p.feel, 40), // how the Kin feels about them (Intimacy Tracker's Feels list); only travels when "private story details" is ticked
    blurb: str(p.blurb, 500),
    canon: str(p.canon, 500),
    issue: str(p.issue, 500),
    issue_status: ['none', 'open', 'simmering', 'resolved'].includes(p.issue_status) ? p.issue_status : 'none',
    closeness: Array.isArray(p.closeness) ? p.closeness.slice(-20).map((c) => ({ at: c?.at, score: Number(c?.score) || 0 })) : [],
    source: str(p.source || '', 20),
    added_at: p.added_at || EPOCH,
    updated_at: p.updated_at || p.added_at || EPOCH,
  };
}

// circles: { [kinId]: { kinName, people: [] } }
export function normalizeCircles(raw) {
  const out = {};
  for (const [kinId, c] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const people = (Array.isArray(c?.people) ? c.people : []).map(normalizePerson).filter(Boolean);
    out[kinId] = { kinName: str(c?.kinName, 60), people };
  }
  return out;
}

// Merge circles: per Kin, people are the same when their names match; the newer edit wins.
// Returns { circles, added, updated } counting people.
export function mergeCircles(base, incoming) {
  const out = normalizeCircles(base);
  let added = 0;
  let updated = 0;
  for (const [kinId, c] of Object.entries(normalizeCircles(incoming))) {
    const cur = out[kinId] || (out[kinId] = { kinName: c.kinName, people: [] });
    if (c.kinName) cur.kinName = c.kinName;
    for (const p of c.people) {
      const i = cur.people.findIndex((x) => norm(x.name) === norm(p.name));
      if (i < 0) { cur.people.push(p); added++; } else if (Date.parse(p.updated_at) > Date.parse(cur.people[i].updated_at)) {
        cur.people[i] = { ...p, id: cur.people[i].id || p.id, rel: p.rel || cur.people[i].rel, feel: p.feel || cur.people[i].feel }; updated++;
      } else if ((p.rel && p.rel !== cur.people[i].rel) || (p.feel && p.feel !== cur.people[i].feel)) {
        // A label (who they are to the Kin, how she feels) arriving on a person we already hold: the sender's label is the truth, nothing else changes.
        cur.people[i] = { ...cur.people[i], rel: p.rel || cur.people[i].rel, feel: p.feel || cur.people[i].feel }; updated++;
      }
    }
  }
  return { circles: out, added, updated };
}

// A secret on its way from another app (for example a Random Events recap) into Secrets, Secrets.
export function normalizeSecret(x) {
  if (!x || !String(x.text || '').trim()) return null;
  return {
    id: str(x.id || '', 80), kin: str(x.kin, 80), text: str(x.text, 1900).trim(), about: str(x.about, 80),
    alias_id: str(x.alias_id || '', 60), alias_name: str(x.alias_name || '', 60), source: str(x.source || '', 40),
    known: x.known === true, // the Kin already knows it (she told it in a recap) rather than a hidden event
    at: x.at || EPOCH,
  };
}

/** The short label shown beside a person's name: who they are to the Kin and, if shared, how she feels. Empty if none. */
export const personTag = (p) => [p?.rel, p?.feel].filter(Boolean).join(' · ');

export function peopleNames(circles, kinId) {
  return (circles?.[kinId]?.people || []).map((p) => p.name);
}

const APP_NAMES = { 'random-events': 'Random Events', 'secrets-secrets': 'Secrets, Secrets', 'other-life': 'The Other Life of a Kin' };

// The text that goes on the clipboard. The first line is for a human who pastes it somewhere by mistake.
export function buildTransfer({ from, aliases = [], circles = {}, secrets = [], now = new Date().toISOString() }) {
  const data = { format: FORMAT, version: 1, from, at: now, aliases, circles: normalizeCircles(circles), secrets: secrets.map(normalizeSecret).filter(Boolean) };
  const n = Object.values(data.circles).reduce((s, c) => s + c.people.length, 0);
  if (data.secrets.length && !n && !aliases.length) {
    return [`Kin apps transfer, copied from ${APP_NAMES[from] || from} on ${now.slice(0, 10)}: ${data.secrets.length === 1 ? '1 secret' : `${data.secrets.length} secrets`}. Open Secrets, Secrets and press Paste to add ${data.secrets.length === 1 ? 'it' : 'them'}.`, BEGIN, JSON.stringify(data), END].join('\n');
  }
  return [
    `Kin apps transfer, copied from ${APP_NAMES[from] || from} on ${now.slice(0, 10)}: ${aliases.filter((a) => !a.deleted).length === 1 ? '1 alias' : `${aliases.filter((a) => !a.deleted).length} aliases`}, ${n === 1 ? '1 person' : `${n} people`}. Open any of your Kin apps and press Paste to bring it in.`,
    BEGIN,
    JSON.stringify(data),
    END,
  ].join('\n');
}

// Finds a transfer anywhere in the clipboard text. Returns { ok: true, aliases, circles, from, at } or { ok: false, error }.
export function parseTransfer(text) {
  const src = String(text || '');
  const a = src.indexOf(BEGIN);
  const b = src.indexOf(END, a + BEGIN.length);
  if (a < 0 || b < 0) return { ok: false, error: src.trim() ? "The clipboard doesn't hold a Kin apps transfer. Press Copy in another Kin app first." : 'The clipboard is empty. Press Copy in another Kin app first.' };
  let data;
  try { data = JSON.parse(src.slice(a + BEGIN.length, b).trim()); } catch { return { ok: false, error: 'The transfer looks cut off or changed, so nothing was imported. Copy it again.' }; }
  if (!data || data.format !== FORMAT) return { ok: false, error: "That isn't a Kin apps transfer." };
  if (Number(data.version) > 1) return { ok: false, error: 'That transfer is from a newer version of the apps. Update this app first.' };
  return { ok: true, from: data.from || '', at: data.at || '', aliases: readAliasFile(data.aliases), circles: normalizeCircles(data.circles), secrets: (Array.isArray(data.secrets) ? data.secrets : []).map(normalizeSecret).filter(Boolean) };
}

export function describeImport({ aliasCount, added, updated, skippedKins, secretCount = 0 }) {
  const bits = [];
  if (secretCount) bits.push(`${secretCount} secret${secretCount === 1 ? '' : 's'}`);
  if (aliasCount) bits.push(`${aliasCount} alias${aliasCount === 1 ? '' : 'es'}`);
  if (added || updated) bits.push(`${added} new and ${updated} updated people`);
  const msg = bits.length ? `Brought in ${bits.join(' and ')}.` : 'Nothing new: everything in it was already here.';
  return skippedKins ? `${msg} ${skippedKins} Kin${skippedKins === 1 ? '' : 's'} in it aren't attached to this app, so their people were left out.` : msg;
}

// ---- clipboard (browser only) ----

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* blocked in the frame: fall back */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* not allowed */ }
  ta.remove();
  return ok;
}

// Reads the clipboard when the frame allows it; null when it doesn't (the caller then shows a paste target).
export async function readClipboard() {
  try { return await navigator.clipboard.readText(); } catch { return null; }
}

// Reading the clipboard from a button is often blocked inside the app frame, but a paste the person makes
// themselves (Ctrl+V, Cmd+V, or press and hold and Paste) always arrives. Listen for it anywhere on the
// screen: a paste into the paste box always imports, and any other paste imports only when it holds a
// transfer and isn't going into a text field.
export function pasteHint() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const ua = `${nav.platform || ''} ${nav.userAgent || ''}`;
  const touch = /iPhone|iPad|iPod|Android/i.test(ua) || (/Mac/i.test(nav.platform || '') && nav.maxTouchPoints > 1)
    || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  if (touch) return 'Press and hold in the box, then tap Paste';
  return `${/Mac/i.test(ua) ? 'Press Cmd+V' : 'Press Ctrl+V'} in the box`;
}

export function listenForPaste(onText) {
  document.addEventListener('paste', (ev) => {
    const t = ev.target;
    const editable = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const text = (ev.clipboardData && ev.clipboardData.getData('text')) || '';
    const mine = !!t && t.id === 'pasteTarget';
    if (!mine && (editable || !text.includes(BEGIN))) return;
    ev.preventDefault();
    onText(text);
  });
}
