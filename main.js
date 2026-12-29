// Secrets, Secrets: private asks the Kin does not remember, kept in a history,
// with the choice to bring chosen answers back into the Kin's mind as secrets, worries,
// desires and more, plus secrets the Kin has not discovered yet.
import { readInput, resolveKin, kins, ask, tell, retire, getJSON, putJSON, end, fail, newId, log, cov } from './src/kin.js';
import { buildTells, tellKey, MODES } from './src/tells.js';
import { putAsync, listAsync, keyFrom } from './src/sync.js';
import { buildPayload, buildInbox, KIND } from './src/hub.js';
import { normalizeSharing, syncOn } from './screen/lib/sharing.js';
import { syncHidden, revealHidden } from './src/hidden.js';
import { logArchive } from './src/runlog.js';
import { settleAsync, dropGone, runArchiveAsync, localIdsAsync } from './src/gone.js';
import { SPEC as ARCHIVE_SPEC } from './src/archive-spec.js';
import { kin as kinCall } from './src/kin.js';
import { normalizeCircles } from './screen/lib/transfer.js';
import { buildClueSeeds, CLUE_SETTINGS_FILE } from './src/clues.js';

const fileFor = (kinId) => `secrets/${kinId}.json`;
// Private feed from the Relationships app (Ben's own account only; never shared/relationships/, which is public).
const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');
const syncRelPath = (kinId) => `sync/relpriv/${safeId(kinId)}.json`; // the same feed, when it came through the sync server
const syncReplyPath = (kinId) => `sync/relreply/${safeId(kinId)}.json`;
const relPath = (kinId) => `shared/relationships-private/${safeId(kinId)}.json`;
const replyPath = (kinId) => `shared/relationships-private/${safeId(kinId)}.reply.json`;
const REL_ACTIONS = ['revealed', 'confessed', 'taken_back'];

const cleanRel = (i) => ({
  id: String(i.id).slice(0, 80), title: String(i.title || '').slice(0, 80), category: String(i.category || '').slice(0, 20),
  stage: String(i.stage || '').slice(0, 60), people: (Array.isArray(i.people) ? i.people : []).map((n) => String(n).slice(0, 60)).slice(0, 6),
  text: String(i.text || '').slice(0, 900), since: String(i.since || '').slice(0, 40), sealed: i.sealed === true,
  ended: String(i.ended || '').slice(0, 40), outcome: String(i.outcome || '').slice(0, 80),
});

// Writes the queued answers to the Relationships app, keeping earlier ones. Fails soft.
async function flushReplies(kinId, rel) {
  if (!rel.pending.length) return true;
  try {
    const cur = await getJSON(replyPath(kinId), { actions: [] });
    const actions = Array.isArray(cur.actions) ? cur.actions : [];
    const have = new Set(actions.map((x) => x.id));
    for (const p of rel.pending) if (!have.has(p.id)) actions.push(p);
    let delivered = false;
    try { await putJSON(replyPath(kinId), { actions }); delivered = true; } catch { /* a copy from the App Library has no shared folder */ }
    // Through the sync server: the next sync sends this file, and Relationships reads it.
    try { if (keyFrom(await getJSON('sync/key.json', null)) && normalizeSharing(await getJSON('sharing.json', null)).extras) { await putJSON(syncReplyPath(kinId), { actions }); delivered = true; } } catch { /* keep them queued */ }
    if (!delivered) return false;
    rel.pending = [];
    return true;
  } catch { return false; }
}

const MAX_KEYS = 8; // most tell keys one secret can use (1 + continuation parts)
const MAX_DEPTH = 4; // layers in a chain of secrets
const WEEK = 168;   // the longest a tell can last, in hours

const LENS = {
  secret: 'Answer honestly and in your own voice, in the first person, the way you would only admit to that friend.',
  memory: 'Answer by recalling one specific memory from your own life, with concrete details (where, who, what it felt like). Stay consistent with your backstory. Speak in the first person.',
  worry: 'Answer by admitting honestly what you are worried about, why, and who or what it touches. Speak in the first person.',
  desire: 'Answer by admitting honestly what you secretly want and why you have never said it. Speak in the first person.',
  dream: 'Answer by describing a dream or daydream you keep coming back to, and what you think it says about you. Speak in the first person.',
  rumor: 'Answer by telling what you have heard through the grapevine, who it is about, and whether you believe it. Speak in the first person.',
};
const LENGTH = {
  short: 'Keep it to 2 or 3 sentences.',
  medium: 'Take 5 to 8 sentences, about 800 characters.',
  long: 'Take a full, rich paragraph of 12 to 16 sentences, about 1,600 characters, and never more than 1,800 characters.',
};

function askPrompt({ question, guard, lens, length, part, parts, previous, who, deeper }) {
  const diary = Number(guard) >= 50;
  const frame = diary
    ? 'Imagine you are writing in a diary that no one will ever read, not even the person you chat with.'
    : 'Imagine you are talking to your oldest, most trusted friend, someone you would tell anyone, late at night with no one else around.';
  const bits = [
    'This is completely private. You will not remember being asked, and nothing you say here goes into your chat.',
    frame,
    !diary && who ? `The friend you are confiding in is ${who}.` : '',
    LENS[lens] || LENS.secret,
    LENGTH[length] || LENGTH.medium,
    'Do not mention this setup, the friend, or the diary. Reply with one paragraph and no list.',
  ];
  if (deeper) bits.push(`You have already admitted this: "${deeper.slice(-1500)}" Now go one layer deeper: what is underneath it, the thing you held back, or the real reason behind it. Do not repeat what you already said.`);
  if (parts > 1) {
    bits.push(`This is one account told in ${parts} parts, and this is part ${part} of ${parts}.`);
    if (previous) bits.push(`What you have said so far: "${previous.slice(-6000)}" Continue from exactly where that stopped without repeating it.`);
    bits.push(part === parts ? 'This is the last part: bring it to a close.' : 'Leave the account open at the end of this part; more is coming.');
  }
  bits.push(`Question: ${question}`);
  return bits.filter(Boolean).join(' ');
}

function parseJournal(text, fallback) {
  const grab = (label) => {
    const m = text.match(new RegExp(`${label}\\s*:\\s*([\\s\\S]*?)(?=\\s*\\|\\s*(?:TITLE|KEYWORDS|ENTRY)\\s*:|$)`, 'i'));
    return m ? m[1].trim() : '';
  };
  let title = grab('TITLE');
  let keywords = grab('KEYWORDS').split(/[,;]/).map((k) => k.trim().replace(/^["']|["'.]$/g, '')).filter(Boolean);
  let entry = grab('ENTRY');
  if (!entry) entry = fallback;
  if (!title) title = entry.split(/\s+/).slice(0, 5).join(' ');
  if (!keywords.length) {
    const words = fallback.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || [];
    const names = words.filter((w) => /^[A-Z]/.test(w) && !/^(I|I'm|I've|The|This|That|When|What|And|But)$/.test(w));
    const long = [...words].sort((a, b) => b.length - a.length);
    keywords = [...new Set([...names, ...long].map((w) => w.toLowerCase()))].slice(0, 4);
  }
  return { title: title.slice(0, 80), keywords: keywords.slice(0, 5), entry: entry.slice(0, 1500) };
}

// Sends one secret as one or more keyed tells. Returns how many tells were sent.
async function sendTells(it, { mode, target, text, ttl, reachOut, kinId }) {
  const tells = buildTells(mode, text, target);
  const used = tells.slice(0, MAX_KEYS);
  for (let i = 0; i < used.length; i++) {
    await tell(used[i], { key: tellKey(it.id, i), ttl, reachOut: i === 0 ? reachOut : undefined, kinId });
  }
  // Any older continuation keys from a longer earlier version are taken back.
  for (let i = used.length; i < (it.told?.parts || 0); i++) await retire(tellKey(it.id, i), kinId);
  return used.length;
}

const TTL = { known: 72, discover: 72, leak: 72 };
const TOLD = new Set(['realized', 'revealed', 'discovered']); // the Kin has been told it
const HIDDEN = new Set(['undiscovered', 'planted', 'teased']); // the Kin does not know it
const STATUS_FOR = {
  private: 'realized', worry: 'realized', desire: 'realized', grudge: 'realized', rumor: 'realized',
  known: 'revealed', discover: 'discovered', tease: 'teased', plant: 'planted',
};

const REFRESH_AGAIN_MS = Number(process.env.SECRETS_REFRESH_DAYS ?? 3) * 86400000; // told again this recently: skip
async function refreshAll() {
  const started = Date.now();
  const list = await kins();
  let n = 0;
  let left = 0;
  for (const k of list) {
    // About 30 Kins can take longer than one run: stop before the limit; a wake a couple of minutes later carries on.
    if (Date.now() - started > 25 * 60000) { left += 1; continue; }
    const path = fileFor(k.id);
    const data = await getJSON(path, { items: [] });
    let changed = false;
    for (const it of data.items || []) {
      if (!it.pinned || !it.told || !it.told.mode || it.told.mode === 'retire') continue;
      if (it.told.refreshed_at && Date.now() - Date.parse(it.told.refreshed_at) < REFRESH_AGAIN_MS) continue;
      try {
        const parts = await sendTells(it, { mode: it.told.mode, target: it.told.target, text: it.told.text, ttl: WEEK, kinId: k.id });
        it.told.parts = parts; it.told.refreshed_at = new Date().toISOString(); changed = true; n++;
        log(`Told a pinned ${it.told.mode} again (${parts.length} part${parts.length === 1 ? '' : 's'}): ${cov(String(it.question || '').slice(0, 60))}`, { kin: k.id, hid: true });
      } catch (e) { log(`Weekly refresh of a pinned item did not work: ${String(e.message || e).slice(0, 80)}`, { kin: k.id, bad: true, hid: true }); /* leave it for next week */ }
    }
    if (changed) await putJSON(path, data);
  }
  if (left) log(`Out of time: ${left} Kin${left === 1 ? '' : 's'} left, carrying on in a couple of minutes.`);
  log(`Weekly refresh done: ${n} pinned item${n === 1 ? '' : 's'} told again.`);
  return end(`Weekly refresh: ${n} pinned item${n === 1 ? '' : 's'} told again.${left ? ` ${left} Kin${left === 1 ? '' : 's'} left, carrying on in a couple of minutes.` : ''}`, left ? { next: new Date(Date.now() + 2 * 60000).toISOString() } : {});
}

// Shares this app's aliases and people through the sync server and takes in the other apps' (the screen applies them).
// Also carries the private Relationships hand-off, which only this app reads. Never throws.
const APP = 'secrets-secrets';
// Opt-in (needs the private-details box and its own box): the first words of secrets you typed yourself, for Random Events'
// clue suggestions. Switching it off sends one empty list per Kin so nothing stays on the server.
async function syncClues(key, list, sharing) {
  const on = sharing.extras === true && (await getJSON(CLUE_SETTINGS_FILE, null))?.clues === true;
  const live = (await getJSON('sync/clues-live.json', null))?.live === true;
  if (!on && !live) return;
  for (const k of list) {
    const sid = safeId(k.id);
    const seeds = on && syncOn(sharing, k.id) ? buildClueSeeds(k.id, await getJSON(fileFor(k.id), { items: [] })) : { v: 1, kinId: k.id, updatedAt: new Date().toISOString(), seeds: [] };
    try { await putJSON(`shared/clue-seeds/${sid}.secrets.json`, seeds); } catch { /* a Library copy has no shared folder */ }
    await putAsync(key, APP, k.id, 'clue-seeds', `secrets-${sid}`, seeds);
  }
  await putJSON('sync/clues-live.json', { live: on });
}

const ARCHIVE_STORE = { read: getJSON, write: putJSON, rm: (p) => kinCall(['files', 'rm', p]).catch(() => {}), ls: () => kinCall(['files', 'ls']).catch(() => '') };
async function syncHub() {
  try {
    const key = keyFrom(await getJSON('sync/key.json', null));
    if (!key) { log('Sync is off (no sync key).'); return 'Sync is off: make or paste a sync key on the screen first.'; }
    const sharing = normalizeSharing(await getJSON('sharing.json', null));
    const list = await kins();
    const first = list[0]?.id || '-';
    const aliases = await getJSON('aliases.json', null);
    // Deleted Kins: her people leave this app's sync (kept in sync/forgotten.json). See src/gone.js for how she is told from an unticked Kin.
    const items = await listAsync(key, APP, first, KIND);
    const had = normalizeCircles(await getJSON('people.json', null));
    const st = await settleAsync({ read: getJSON, write: putJSON, app: APP, own: list.map((x) => x.id), items, circles: had, localIds: await localIdsAsync(ARCHIVE_STORE, ARCHIVE_SPEC) });
    const moved = await runArchiveAsync({ store: ARCHIVE_STORE, spec: ARCHIVE_SPEC, gone: st.gone, restore: st.restoreIds, kinNames: st.kinNames });
    logArchive(st, moved);
    if (moved.problems.length) await putJSON('sync/archive-problems.json', { at: new Date().toISOString(), problems: moved.problems });
    if (st.gone.length || st.backCount) await putJSON('people.json', st.circles);
    await putAsync(key, APP, first, KIND, APP, buildPayload({ app: APP, aliases, circles: st.circles, kins: list, sharing }));
    await putJSON('sync/inbox.json', dropGone(buildInbox({ app: APP, items, sharing }), st.gone));
    if (!sharing.extras && (await getJSON('sync/rel-live.json', null))?.live) {
      // The box was unticked: overwrite the replies already on the server with empty ones.
      for (const k of list) await putAsync(key, APP, k.id, 'rel-reply', safeId(k.id), { actions: [] });
      await putJSON('sync/rel-live.json', { live: false });
    }
    try { await syncHidden(key, list, sharing.extras); } catch { /* the rest of the sync goes on */ }
    try { await syncClues(key, list, sharing); } catch { /* the rest of the sync goes on */ }
    // One list answers for every Kin on the key, so ask once, not once per Kin.
    const relAll = sharing.extras ? await listAsync(key, APP, first, 'rel-private') : [];
    for (const k of list) {
      if (!sharing.extras || !syncOn(sharing, k.id)) continue; // hidden storylines only with "Also sync private story details"
      const sid = safeId(k.id);
      const got = relAll.find((x) => x.id === sid);
      if (got) await putJSON(syncRelPath(k.id), got.value);
      const rep = await getJSON(syncReplyPath(k.id), null);
      if (rep) { await putAsync(key, APP, k.id, 'rel-reply', sid, rep); await putJSON('sync/rel-live.json', { live: true }); }
    }
    await putJSON('sync/last.json', { at: new Date().toISOString(), note: items.some((i) => i.id !== APP) ? 'other apps found' : 'no other app has shared yet' });
    log('Synced people and aliases with the server.');
    return 'Synced.';
  } catch (e) { log(`Sync did not work: ${String(e.message || e).slice(0, 100)}`, { bad: true }); return `Sync did not work: ${String(e.message || e).slice(0, 120)}`; }
}

async function main() {
  const input = await readInput();
  process.env.KIN_SYNC_SRC = input.trigger === 'action' ? 'user' : 'auto';
  log(`Run started: ${input.trigger === 'action' ? `action ${input.action || '?'} (from the screen or a Kin)` : input.trigger || 'unknown trigger'}`, { kin: input.trigger === 'action' ? input.input?.kin_id || input.kin || '' : '' });
  if (input.trigger === 'schedule') { await syncHub(); return refreshAll(); }
  if (input.trigger === 'wake') return refreshAll();
  if (input.trigger !== 'action') return end('Nothing to do: this app works from its screen.');
  if (input.action === 'sync_now') return end(await syncHub());
  if (input.action === 'reveal_hidden') {
    const b = input.input || {};
    const kinId = b.kin_id || input.kin;
    const sharing = normalizeSharing(await getJSON('sharing.json', null));
    if (!kinId || !b.id) return fail('No person given.');
    if (!sharing.extras) return fail('Hidden people are off: tick "Also sync private story details" in Settings.');
    log(`Uncovering ${cov(String(b.id))} (${b.mode === 'look' ? 'look' : 'snoop'})`, { kin: kinId, hid: true });
    return end(await revealHidden(keyFrom(await getJSON('sync/key.json', null)), kinId, String(b.id), b.mode === 'look' ? 'look' : 'snoop'));
  }
  const a = input.input || {};
  const kin = await resolveKin({ kin_id: a.kin_id, kin: input.kin });
  const path = fileFor(kin.id);
  const data = await getJSON(path, { items: [] });

  if (input.action === 'ask_secret') {
    const question = String(a.question || '').trim();
    if (!question) return fail('Type a question first.');
    const lens = LENS[a.lens] ? a.lens : 'secret';
    const length = LENGTH[a.length] ? a.length : 'medium';
    const total = Math.min(4, Math.max(1, Math.round(Number(a.parts) || 1)));
    const aliasName = String(a.alias_name || '').trim().slice(0, 60);
    const who = aliasName ? `${aliasName}${a.alias_extra ? ` (${String(a.alias_extra).slice(0, 300)})` : ''}` : '';
    let parent = null;
    if (a.parent_id) {
      parent = data.items.find((it) => it.id === a.parent_id);
      if (!parent) return fail('The secret to go deeper from was not found. Reopen the screen and try again.');
      if ((parent.depth || 1) >= MAX_DEPTH) return fail('This is as deep as it goes.');
    }
    const chapters = [];
    for (let part = 1; part <= total; part++) {
      try {
        const reply = await ask(askPrompt({
          question, guard: a.guard, lens, length, part, parts: total, previous: chapters.join('\n\n'), who, deeper: parent ? parent.answer : '',
        }), kin.id);
        chapters.push(reply.slice(0, 1900));
      } catch (err) {
        if (!chapters.length) throw err;
        break; // keep the chapters that did come back
      }
    }
    const item = {
      id: newId(), question, answer: chapters.join('\n\n'), parts: chapters, lens, length,
      category: a.category || '', guard: Number(a.guard) >= 50 ? 'diary' : 'friend',
      asked_at: new Date().toISOString(), status: 'hidden', journal: null,
      alias_id: a.alias_id ? String(a.alias_id).slice(0, 60) : undefined, alias_name: aliasName || undefined,
    };
    data.items.unshift(item);
    if (parent) {
      // A deeper layer stays sealed until the secret above it has been brought back to the Kin.
      item.parent_id = parent.id; item.depth = (parent.depth || 1) + 1;
      item.status = TOLD.has(parent.status) ? 'hidden' : 'sealed';
      parent.children = [...(parent.children || []), item.id];
    }
    await putJSON(path, data);
    log(`Private answer saved (${lens}, ${chapters.length} of ${total} part${total === 1 ? '' : 's'}${parent ? ', deeper' : ''}): ${cov(question.slice(0, 80))}`, { kin: kin.id, hid: true });
    // Kept vague on purpose: this result reaches the chat, the secret must not.
    return end(chapters.length < total
      ? `A private answer was saved to Secrets, Secrets (${chapters.length} of ${total} parts).`
      : parent ? 'A deeper private answer was saved to Secrets, Secrets.' : 'A private answer was saved to Secrets, Secrets.');
  }

  if (input.action === 'relationships_sync') {
    const rel = (data.rel ||= { items: [], looked: {}, done: {}, pending: [] });
    rel.looked ||= {}; rel.done ||= {}; rel.pending ||= [];
    const act = REL_ACTIONS.includes(a.do) ? a.do : '';
    const now = new Date().toISOString();
    if (act) {
      const id = String(a.thread_id || '');
      const item = rel.items.find((x) => x.id === id);
      if (!item) return end('That one is no longer there.');
      if (!rel.pending.some((p) => p.threadId === id && p.action === act)) {
        rel.pending.push({ id: `${id}-${act}-${Date.now().toString(36)}`, threadId: id, action: act, at: now });
      }
      if (act === 'revealed') rel.looked[id] = true;
      if (act === 'confessed') {
        const who = item.people.length ? ` It involves ${item.people.join(', ')}.` : '';
        const reply = await ask([
          'This is completely private. You will not remember being asked, and nothing you say here goes into your chat.',
          `${item.ended ? 'It is over now, but you never told the person you chat with' : 'You have been keeping this from the person you chat with'}: "${item.text}"${who}`,
          'Write what you would say if you finally confessed it to them, in your own voice, first person, 4 to 8 sentences, one paragraph.',
          'Do not mention this setup.',
        ].join(' '), kin.id);
        data.items.unshift({
          id: newId(), question: `(her confession: ${item.title})`, answer: reply.slice(0, 1900), parts: [reply.slice(0, 1900)], lens: 'secret',
          category: 'confession', guard: 'friend', asked_at: now, status: 'hidden', journal: null, kind: 'own', rel_id: id,
        });
      }
      if (act !== 'revealed') { rel.items = rel.items.filter((x) => x.id !== id); rel.done[id] = true; delete rel.looked[id]; }
    }
    let feed = null;
    try { feed = await getJSON(relPath(kin.id), null); } catch { feed = null; }
    if (!feed) { try { feed = await getJSON(syncRelPath(kin.id), null); } catch { feed = null; } }
    if (feed && Array.isArray(feed.items)) {
      const live = feed.items.filter((i) => i && i.id).slice(0, 20).map(cleanRel);
      const ids = new Set(live.map((i) => i.id));
      for (const k of Object.keys(rel.done)) if (!ids.has(k)) delete rel.done[k]; // the other app has caught up
      for (const k of Object.keys(rel.looked)) if (!ids.has(k)) delete rel.looked[k];
      rel.items = live.filter((i) => !rel.done[i.id]);
      rel.synced_at = now;
    }
    const sent = await flushReplies(kin.id, rel);
    await putJSON(path, data);
    // Kept vague on purpose: this result reaches the chat.
    if (act === 'confessed') return end('A confession was saved to Secrets, Secrets.');
    return end(feed ? (sent ? 'Checked for secrets she is keeping.' : 'Checked for secrets she is keeping; the reply will be sent next time.') : 'Nothing to show from the Relationships app.');
  }

  let chosen = data.items.filter((it) => (a.ids || []).includes(it.id));
  if (!chosen.length) return fail('None of the chosen secrets were found. Reopen the screen and try again.');
  if (input.action === 'reveal_secrets') {
    const open = chosen.filter((it) => it.status !== 'sealed');
    if (!open.length) return fail('Sealed secrets unlock when the secret above them is brought back.');
    chosen = open;
  }

  if (input.action === 'reveal_secrets') {
    const mode = MODES.includes(a.mode) ? a.mode : 'private';
    // "You know" with no name means the alias the user is chatting as.
    const target = String(a.target || (a.mode === 'known' ? a.alias_name : '') || '').trim().slice(0, 80);
    const override = chosen.length === 1 ? String(a.text || '').trim().slice(0, 4000) : '';
    const now = new Date().toISOString();
    log(`${mode === 'retire' ? 'Taking back' : 'Bringing back'} ${chosen.length} secret${chosen.length === 1 ? '' : 's'} (${mode})${target ? ` for ${cov(target)}` : ''}`, { kin: kin.id, hid: true });

    if (mode === 'retire') {
      for (const it of chosen) {
        for (let i = 0; i < MAX_KEYS; i++) await retire(tellKey(it.id, i), kin.id);
        it.status = it.status === 'planted' || it.status === 'teased' ? 'undiscovered' : (it.status === 'discovered' ? 'discovered' : 'hidden');
        it.pinned = false; it.told = null;
      }
      await putJSON(path, data);
      return end(`Took back what the Kin was told about ${chosen.length} secret${chosen.length > 1 ? 's' : ''}.`);
    }

    if (mode === 'leak' && !target) return fail('Say who it leaks to first.');
    let unlocked = 0;
    for (const it of chosen) {
      const text = override || it.told?.text || it.answer;
      // A leak of something the Kin does not know yet is told without the secret: it only notices odd behaviour.
      const hiddenFromKin = mode === 'leak' && HIDDEN.has(it.status);
      const tellMode = hiddenFromKin ? 'watched' : mode;
      const ttl = a.pin || mode === 'plant' ? WEEK : (hiddenFromKin ? WEEK : (TTL[mode] || WEEK));
      const reachOut = a.reach_out || mode === 'known' || mode === 'discover' || (mode === 'leak' && !hiddenFromKin) ? 'soon' : undefined;
      const parts = await sendTells(it, { mode: tellMode, target, text, ttl, reachOut, kinId: kin.id });
      if (!hiddenFromKin) it.status = mode === 'leak' ? 'revealed' : STATUS_FOR[mode];
      it.revealed_at = now;
      it.pinned = !!a.pin;
      it.told = { mode: tellMode, target, text, parts, told_at: now };
      if (['known', 'leak'].includes(mode) && target && !(it.knows || []).some((n) => n.toLowerCase() === target.toLowerCase())) it.knows = [...(it.knows || []), target];
      // Telling a secret opens the layer beneath it, unless all the Kin got was a vague feeling.
      if (!['tease'].includes(mode) && !hiddenFromKin) {
        for (const cid of it.children || []) {
          const c = data.items.find((x) => x.id === cid);
          if (c && c.status === 'sealed') { c.status = 'hidden'; c.unlocked_at = now; unlocked++; }
        }
      }
    }
    await putJSON(path, data);
    const n = chosen.length; const s = n > 1 ? 's' : '';
    const done = {
      known: `Told the Kin the person knows about ${n} of its secret${s}.`,
      discover: `The Kin has just found out about ${n} thing${s}.`,
      leak: `It has leaked to ${target} (${n} secret${s}).`,
      tease: `The Kin has a nagging feeling about ${n} thing${s}.`,
      plant: `${n} undiscovered secret${s} planted: the Kin will let ${n > 1 ? 'them' : 'it'} surface when the story fits.`,
    }[mode] || `${n} ${mode === 'private' ? 'secret' : mode}${s} back on the Kin's mind for the next week.`;
    return end(done + (a.pin ? ' Kept fresh weekly.' : '') + (unlocked ? ` ${unlocked} deeper secret${unlocked > 1 ? 's' : ''} unlocked.` : ''));
  }

  if (input.action === 'journal_draft') {
    for (const it of chosen) {
      const reply = await ask([
        `Here is a private thought of yours: "${it.answer.slice(0, 3000)}"`,
        'Turn it into a short journal entry in your own voice, first person.',
        'Reply on one line in exactly this form:',
        'TITLE: <3 to 6 words> | KEYWORDS: <3 to 5 single words or names, comma-separated> | ENTRY: <2 to 4 sentences>',
      ].join(' '), kin.id).catch(() => '');
      it.journal = { ...parseJournal(reply, it.answer), drafted_at: new Date().toISOString() };
    }
    await putJSON(path, data);
    return end(`Journal drafts are ready for ${chosen.length} secret${chosen.length > 1 ? 's' : ''}.`);
  }

  return fail(`Unknown action: ${input.action}`);
}

main().catch((err) => { log(`Run failed: ${String(err.message || err).slice(0, 100)}`, { bad: true }); return fail(err.message || String(err)); });
