// The Sync card, the sharing boxes, and applying what other apps sent. Shared by every app that syncs through
// the sync server. The app passes in how it reads and writes files, how to run its sync action, and how it
// imports a transfer, so this works in each app's own screen.
import { makeKey, normalizeKey } from './synckey.js';
import { syncCard } from './syncui.js';
import { sharingCard, normalizeSharing, SHARING_FILE } from './sharing.js';
import { buildTransfer, normalizeCircles } from './transfer.js';
import { makeLogger, logCardHtml, fillLog } from './synclog.js';

export const KEY_FILE = 'sync/key.json';
export const INBOX_FILE = 'sync/inbox.json';
export const CLEARED_FILE = 'sync/cleared.json';
export const OFFER_FILE = 'sync/restore-offer.json';
export const ANSWER_FILE = 'sync/restore-answers.json';
const APPLIED_FILE = 'sync/applied.json';
const REPLACED_FILE = 'sync/replaced.json';
const LAST_FILE = 'sync/last.json';

export const makePanel = (io) => ({ key: null, reveal: false, sharing: normalizeSharing(null), last: null, logger: makeLogger(io.read, io.write), ...io });

export async function loadPanel(p) {
  p.key = normalizeKey((await p.read(KEY_FILE, null))?.key);
  p.sharing = normalizeSharing(await p.read(SHARING_FILE, null));
  p.last = await p.read(LAST_FILE, null);
  const o = await p.read(OFFER_FILE, null);
  p.offers = Array.isArray(o?.offers) ? o.offers : [];
}

/** Draws into host and wires its buttons. Call again after anything changes. */
export function drawPanel(p, host) {
  if (!host) return;
  const when = p.last?.at ? `Last synced ${new Date(p.last.at).toLocaleString()}${p.last.note ? `: ${p.last.note}` : ''}.` : 'Not synced yet.';
  host.innerHTML = offerCardHtml(p.offers) + sharingCard(p.sharing, p.kins(), { kinId: p.kinId ? p.kinId() : null, extras: p.extras || null })
    + syncCard(p.key, { reveal: p.reveal, what: p.syncWhat || 'your characters (aliases), which of your Kins know each one, and the people you added in your Kins\' lives' })
    + (p.key ? `<div class="card"><p><button data-sync-now>Sync now</button></p><p class="small muted">${when} Apps also sync by themselves when they run. A person an incoming edit replaces is kept in sync/replaced.json, so nothing is lost silently.</p></div>` : '')
    + logCardHtml(null);
  fillLog(p.logger, host);
  host.querySelector('[data-log-refresh]')?.addEventListener('click', () => fillLog(p.logger, host));
  const q = (s) => host.querySelector(s);
  const redraw = () => drawPanel(p, host);
  if (p.onChange) p.onChange(!!p.key); // the app hides its copy-and-paste boxes while sync is on
  q('#shareAll')?.addEventListener('change', async (e) => { p.sharing = normalizeSharing({ ...p.sharing, sync: e.target.value }); await p.write(SHARING_FILE, p.sharing); redraw(); });
  q('#shareExtras')?.addEventListener('change', async (e) => {
    p.sharing = normalizeSharing({ ...p.sharing, extras: e.target.checked }); await p.write(SHARING_FILE, p.sharing);
    if (p.key && p.runAction) { try { await p.runAction('sync_now'); } catch { /* the next nightly sync does it */ } } // replaces what the server holds right away
    redraw();
  });
  // An app may hang one more box under the private-details box (extras.child); it is unclickable while that box is unticked.
  q('#shareChild')?.addEventListener('change', async (e) => {
    if (p.extras?.child?.onChange) await p.extras.child.onChange(e.target.checked);
    if (p.key && p.runAction) { try { await p.runAction('sync_now'); } catch { /* the next nightly sync does it */ } }
    redraw();
  });
  host.querySelectorAll('[data-sharekin]').forEach((s) => s.addEventListener('change', async () => {
    const kins = { ...p.sharing.kins }; if (s.value) kins[s.dataset.sharekin] = s.value; else delete kins[s.dataset.sharekin];
    p.sharing = normalizeSharing({ ...p.sharing, kins }); await p.write(SHARING_FILE, p.sharing); redraw();
  }));
  q('[data-sync-make]')?.addEventListener('click', async () => { p.key = makeKey(); p.reveal = true; await p.write(KEY_FILE, { key: p.key }); p.logger.add('Made a new sync key'); if (p.onKey) await p.onKey(p.key); redraw(); });
  q('[data-sync-use]')?.addEventListener('click', async () => {
    const k = normalizeKey(q('#syncIn').value);
    if (!k) return p.toast("That doesn't look like a sync key. It is 25 letters and numbers.");
    p.key = k; p.reveal = false; await p.write(KEY_FILE, { key: k }); p.logger.add('Sync key pasted in'); if (p.onKey) await p.onKey(k); redraw();
  });
  q('[data-sync-show]')?.addEventListener('click', () => { p.reveal = !p.reveal; redraw(); });
  q('[data-sync-forget]')?.addEventListener('click', async () => { p.key = null; p.reveal = false; await p.write(KEY_FILE, {}); p.logger.add('Sync stopped for this app'); if (p.onKey) await p.onKey(null); redraw(); });
  host.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
    const ans = (await p.read(ANSWER_FILE, null)) || {};
    ans[b.dataset.restore] = b.dataset.answer;
    await p.write(ANSWER_FILE, ans);
    p.toast(b.dataset.answer === 'yes' ? 'Putting her people back…' : 'Leaving her out.');
    if (p.runAction) { try { await p.runAction('sync_now'); } catch { /* the next nightly sync does it */ } }
    await loadPanel(p); redraw();
  }));
  q('[data-sync-now]')?.addEventListener('click', async () => { p.toast('Syncing…'); await syncNow(p); redraw(); });
}

/** Runs the app's sync (sends this app's data, fetches the others'), then applies what arrived. */
export async function syncNow(p) {
  p.logger.add('Sync now pressed');
  const r = await p.runAction('sync_now');
  const n = await applyInbox(p);
  p.logger.add(r && r.ok === false ? 'Sync now did not work' : n ? `Sync now brought in changes from ${n} app${n === 1 ? '' : 's'}` : 'Sync now: nothing new');
  p.last = await p.read(LAST_FILE, null);
  p.toast((r && r.ok === false ? 'Sync did not work. Check the key and try again.' : n ? `Synced. Brought in changes from ${n} app${n === 1 ? '' : 's'}.` : 'Synced. Nothing new.') + (p.lastCleared ? ` ${p.lastCleared}` : ''));
  return n;
}

/**
 * Applies each other app's latest update once, through the app's own import (so its rules about people and aliases
 * hold). People an incoming edit would replace are kept first. Returns how many updates were applied.
 */
export async function applyInbox(p) {
  p.lastCleared = await takeCleared(p);
  if (p.lastCleared) { p.logger.add(p.lastCleared); p.toast(p.lastCleared); }
  const inbox = await p.read(INBOX_FILE, null);
  if (!inbox || !Array.isArray(inbox.items) || !inbox.items.length) return 0;
  const applied = (await p.read(APPLIED_FILE, {})) || {};
  let n = 0;
  for (const it of inbox.items) {
    if (applied[it.from] && applied[it.from] >= it.at) continue;
    const replaced = p.replacedBy ? await p.replacedBy(it.circles) : [];
    if (replaced.length) {
      const old = (await p.read(REPLACED_FILE, [])) || [];
      await p.write(REPLACED_FILE, [...replaced.map((r) => ({ ...r, at: new Date().toISOString(), from: it.from })), ...(Array.isArray(old) ? old : [])].slice(0, 50));
    }
    await p.importText(buildTransfer({ from: it.from, aliases: it.aliases, circles: it.circles, secrets: it.secrets, now: it.at || new Date().toISOString() }));
    applied[it.from] = it.at; n++;
  }
  if (n) await p.write(APPLIED_FILE, applied);
  return n;
}

/** Which people an incoming circles object would replace (same name, newer edit), so they can be kept first. */
export function replacedBy(base, incoming) {
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const out = [];
  const b = normalizeCircles(base);
  for (const [kid, c] of Object.entries(normalizeCircles(incoming))) {
    for (const p of c.people) {
      const cur = (b[kid]?.people || []).find((x) => norm(x.name) === norm(p.name));
      if (cur && Date.parse(p.updated_at) > Date.parse(cur.updated_at)) out.push({ kin: kid, was: cur, from: 'sync' });
    }
  }
  return out;
}

/** Deleted Kins the run code cleared out of sync since last time. Told once, then remembered as told. Returns the sentence or ''. */
export async function takeCleared(p) {
  const c = await p.read(CLEARED_FILE, null);
  const pending = c && Array.isArray(c.pending) ? c.pending : [];
  if (!pending.length) return '';
  await p.write(CLEARED_FILE, { pending: [], done: [...(Array.isArray(c.done) ? c.done : []), ...pending.map((x) => x.id)].slice(-200) });
  const names = pending.map((x) => x.name).filter(Boolean);
  const n = pending.length;
  return `${n} Kin${n === 1 ? '' : 's'} no longer on your account${names.length ? ` (${names.join(', ')})` : ''} ${n === 1 ? 'was' : 'were'} cleared out of sync. Her people and this app's data about her were moved to a backup (archive and sync/forgotten.json), not deleted. If she is attached again you can put her back.`;
}

/** A Kin that was cleared from sync earlier (deleted, or unticked everywhere) is attached again: ask before her people come back. */
export function offerCardHtml(offers) {
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return (Array.isArray(offers) ? offers : []).map((o) => `<div class="card"><h3>${esc(o.name || 'A Kin')} was here before</h3><p class="small muted">She was cleared out of sync on ${esc(String(o.clearedAt || '').slice(0, 10))}. Her saved people${Number(o.people) ? ` (${Number(o.people)})` : ''} and what this app kept about her (log, storylines, secrets, events and so on) were moved to a backup file, not deleted. Put her back in this app? Leaving her out keeps the backup as it is.</p><p><button data-restore="${esc(o.id)}" data-answer="yes">Put her back</button> <button data-restore="${esc(o.id)}" data-answer="no">Leave her out</button></p></div>`).join('');
}
