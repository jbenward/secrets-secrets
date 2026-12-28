import * as A from './lib/aliases.js';
import * as AT from './lib/aliastab.js';
import * as T from './lib/transfer.js';
import * as SP from './lib/syncpanel.js';
import * as CH from './lib/chrome.js';
import * as H from './lib/hiddenpeople.js';

(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  const STARTERS = [
    ['Fears', 'secret', 'fears', 'What is something you are secretly afraid of that you have never admitted to anyone?'],
    ['Regrets', 'secret', 'regrets', 'What is something you have done that you have never told anyone about?'],
    ['Embarrassing', 'secret', 'embarrassing', 'What is the most embarrassing thing that ever happened to you that nobody knows about?'],
    ['Crushes', 'secret', 'crushes', 'Do you have a secret crush on anyone? Who, and why?'],
    ['Ideal partner', 'secret', 'ideal', 'Describe your ideal partner, honestly, including the parts you would be embarrassed to say out loud.'],
    ['About me', 'secret', 'about me', 'How do you really feel about the person you chat with every day? Be completely honest.'],
    ['Surprise me', 'secret', 'surprise', 'What is the one thing you most hope nobody ever finds out about you?'],
    ['Childhood', 'memory', 'childhood', 'What is a childhood memory you think about more than you let on?'],
    ['A turning point', 'memory', 'turning point', 'Tell me about the moment your life changed direction, and what you have never said about it.'],
    ['First time', 'memory', 'first', 'What is a first-time memory (love, loss, a big mistake) you still replay?'],
    ['Family', 'worry', 'family', 'What are you most worried about when it comes to your family?'],
    ['Being found out', 'worry', 'found out', 'What are you most afraid someone close to you will find out, and who?'],
    ['The future', 'worry', 'future', 'What keeps you awake worrying about the next few years?'],
    ['Longing', 'desire', 'longing', 'What do you want more than anything that you have never asked for?'],
    ['Another life', 'desire', 'another life', 'If nobody would judge you, what would you do with your life tomorrow?'],
    ['Recurring dream', 'dream', 'dream', 'Tell me about a dream you keep having.'],
    ['Daydream', 'dream', 'daydream', 'What do you daydream about when you think no one is watching?'],
    ['Grapevine', 'rumor', 'gossip', 'What is the juiciest thing you have heard about someone you know, and do you believe it?'],
    ['About us', 'rumor', 'about us', 'What have people said about you and me that you have not mentioned?'],
  ];
  const STATUS = {
    hidden: ['Hidden', 'b-hidden'], realized: ['On its mind', 'b-accent'], revealed: ['You know', 'b-warn'],
    undiscovered: ['Not discovered', 'b-hidden'], planted: ['Waiting to surface', 'b-accent'],
    teased: ['Teased', 'b-accent'], discovered: ['Discovered', 'b-warn'], sealed: ['Sealed', 'b-hidden'],
  };

  let kinsList = [];
  let kinId = '';
  let data = { items: [] };
  let canSave = false;
  const selected = new Set();
  let category = '';
  let lens = 'secret';
  let busy = false;
  let aliases = [];
  let aliasId = '';
  let idMap = {};
  const LOCAL_ALIASES = 'aliases.json';
  const PEOPLE_FILE = 'people.json';
  let circles = {}; // people in each Kin's life, pasted in from The Other Life of a Kin

  function setStatus(text, kind) {
    $('statusText').textContent = text; $('statusDot').className = 'dot ' + (kind || '');
    chrome.setStatus({ good: 'ok', busy: 'busy', warn: 'wait', bad: 'bad' }[kind] || 'ok', text);
  }
  const chrome = CH.mountChrome({
    host: $('chrome'), title: 'Secrets, Secrets', tab: 'secrets',
    tabs: [['secrets', 'Secrets'], ['aliases', 'Aliases'], ['settings', 'Settings'], ['how', 'How to use']],
    onLog: (t) => panel.logger.add(t),
    onKin: async (id) => { kinId = id; selected.clear(); $('drafts').classList.add('hidden'); await load(); },
    onAlias: async (id) => {
      aliasId = id; renderHistory();
      if (canSave) { data.alias_id = aliasId; try { await Kin.writeJSON(path(), data); } catch {} }
    },
    onTab: (t) => { CH.showPane(t); if (t === 'settings') drawSync(); if (t === 'aliases') renderAliasList(); },
  });
  $('howHost').innerHTML = CH.howToHtml({ app: 'secrets-secrets', name: 'Secrets, Secrets',
    basics: [
      'Pick your Kin (Working Kin) and who you are chatting as (My alias) at the top. The Aliases tab says which Kins know which alias.',
      'On Secrets, choose a Kind (secret, memory, worry, desire, dream, rumor), a Length and how many Parts, then pick a starter or write your own question.',
      'Move the Guard slider: low is an oldest friend, high is a diary no one reads. Press Send. The answer is kept out of her memory.',
      'Select secrets in History and use Bring back as to decide how they surface: a private realization, a worry, a leak, or let it surface by itself.',
      'Write your own lets you invent a secret she has not discovered yet.',
    ],
    tips: [
      'Try Let it surface by itself with Keep fresh weekly. The secret becomes part of her story without you pushing it.',
      'Go deeper on a selected secret to find what is underneath it. Up to four layers.',
      'Add the people in her life under Settings (Copy everything and Paste), so secrets can be about, or leak to, real names.',
      'Random Events recaps can become secrets with one press, and Relationships can hand over what she is keeping private.',
      'Her answers are one paragraph of about 1,900 characters at most, so use Parts for longer stories.',
    ] });

  function setBusy(b) {
    busy = b;
    ['send', 'reveal', 'journal', 'del'].forEach((id) => { $(id).disabled = b || (id !== 'send' && !selected.size) || (!canSave && id !== 'send'); });
    $('send').disabled = b || !kinId;
    const one = selected.size === 1 ? data.items.find((it) => selected.has(it.id)) : null;
    $('deeper').disabled = b || !canSave || !one || one.status === 'sealed' || (one.depth || 1) >= 4;
  }
  const path = () => `secrets/${kinId}.json`;


  // ---------- Aliases (the same for every Kin) ----------

  // Aliases and people live in this app's own files and move between Kin apps with Copy and Paste.
  async function syncAliases() {
    let local = [];
    try { local = A.readAliasFile(await Kin.readJSON(LOCAL_ALIASES, null)); } catch {}
    try { circles = T.normalizeCircles(await Kin.readJSON(PEOPLE_FILE, null)); } catch {}
    const merged = A.mergeAliases(local);
    aliases = merged.aliases; idMap = merged.idMap;
    if (!A.sameAliases(aliases, local)) Kin.writeJSON(LOCAL_ALIASES, A.aliasFile(aliases)).catch(() => {});
  }
  let aliasTimer = null;
  function saveAliases() {
    clearTimeout(aliasTimer);
    aliasTimer = setTimeout(() => { Kin.writeJSON(LOCAL_ALIASES, A.aliasFile(aliases)).catch(() => {}); }, 900);
  }
  const liveAliases = () => A.liveAliases(aliases);
  const currentAlias = () => A.aliasesForKin(aliases, kinId).find((a) => a.id === aliasId) || null;

  function renderAliasPick() {
    aliasId = chrome.setAliases(liveAliases(), aliasId, kinId);
  }
  // The grid of aliases against Kins, shared by every Kin app: which Kin knows which alias.
  const aliasCtx = {
    get aliases() { return aliases; },
    get kins() { return kinsList; },
    toast: (m) => setStatus(m, 'warn'),
    rerender: () => renderAliasList(),
    save: async (list) => { aliases = list; saveAliases(); renderAliasPick(); renderHistory(); },
  };
  function renderAliasList() {
    $('aliasGrid').innerHTML = AT.aliasTabHtml({ aliases, kins: kinsList, kinId });
  }

  // ---------- Copy and paste between Kin apps ----------

  function renderPeopleHints() {
    const dl = $('peopleList'); dl.textContent = '';
    (circles[kinId]?.people || []).forEach((p) => { const o = document.createElement('option'); o.value = p.name; if (T.personTag(p)) o.label = `${p.name} (${T.personTag(p)})`; dl.appendChild(o); });
    const total = Object.values(circles).reduce((n, c) => n + c.people.length, 0);
    $('txInfo').textContent = total ? `Holding ${total} people. For this Kin: ${(circles[kinId]?.people || []).map((p) => (T.personTag(p) ? `${p.name} (${T.personTag(p)})` : p.name)).join(', ') || 'none'}. They appear as suggestions in the Who boxes.` : 'No people yet. Copy from The Other Life of a Kin and paste here, and its people appear as suggestions in the Who boxes.';
  }
  function txStatus(text, kind) { setStatus(text, kind); $('txInfo2').textContent = text; }
  async function txCopy() {
    const text = T.buildTransfer({ from: 'secrets-secrets', aliases, circles });
    txStatus((await T.copyText(text)) ? 'Copied. Open another Kin app and press Paste.' : "Couldn't copy here. Try again.", 'good');
  }
  async function txPaste() {
    const text = await T.readClipboard();
    if (text === null) { $('pasteHint').textContent = `This device won't let the app read the clipboard directly. ${T.pasteHint()}: it imports as soon as it lands.`; $('pasteBox').classList.remove('hidden'); $('pasteTarget').focus(); return; }
    importTransfer(text);
  }
  async function importTransfer(text) {
    const r = T.parseTransfer(text);
    if (!r.ok) return txStatus(r.error, 'bad');
    const before = new Map(aliases.map((a) => [a.id, JSON.stringify(a)]));
    const m = A.mergeAliases(aliases, r.aliases);
    const changed = A.liveAliases(m.aliases).filter((a) => before.get(a.id) !== JSON.stringify(a)).length;
    aliases = m.aliases; Object.assign(idMap, m.idMap);
    if (changed || m.aliases.length !== before.size) saveAliases();
    const merged = T.mergeCircles(circles, r.circles);
    circles = merged.circles;
    if (merged.added || merged.updated) Kin.writeJSON(PEOPLE_FILE, circles).catch(() => txStatus('Could not save the people.', 'bad'));
    const secretCount = await addPastedSecrets(r.secrets);
    $('pasteBox').classList.add('hidden'); $('pasteTarget').value = '';
    txStatus(T.describeImport({ aliasCount: changed, added: merged.added, updated: merged.updated, skippedKins: 0, secretCount }), 'good');
    renderAliasPick(); renderAliasList(); renderPeopleHints(); renderHistory();
  }

  // Secrets sent from another app (a Random Events recap): added to that Kin's history, once each.
  async function addPastedSecrets(list) {
    let n = 0;
    const attached = new Set(kinsList.map((k) => k.id));
    const byKin = {};
    list.filter((x) => attached.has(x.kin)).forEach((x) => { (byKin[x.kin] ||= []).push(x); });
    for (const [kid, items] of Object.entries(byKin)) {
      const doc = kid === kinId ? data : await Kin.readJSON(`secrets/${kid}.json`, { items: [] }).catch(() => null);
      if (!doc || !Array.isArray(doc.items)) continue;
      const have = new Set(doc.items.map((it) => it.id));
      let touched = false;
      for (const x of items) {
        const id = x.id || `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        if (have.has(id)) continue;
        doc.items.unshift({
          id, question: '(from Random Events)', answer: x.text, parts: [x.text], kind: 'own', lens: 'secret',
          category: x.known ? 'from events' : 'undiscovered', guard: 'friend', asked_at: x.at, status: x.known ? 'hidden' : 'undiscovered', journal: null,
          alias_id: x.alias_id || undefined, alias_name: x.alias_name || undefined,
          told: x.about ? { mode: '', target: x.about, text: '' } : null,
        });
        n++; touched = true;
      }
      if (touched) {
        try { await Kin.writeJSON(`secrets/${kid}.json`, doc); } catch { txStatus('Could not save the secret.', 'bad'); n = 0; }
      }
    }
    if (n) { renderHistory(); setBusy(busy); }
    return n;
  }

  function aliasInfo() {
    const a = currentAlias();
    if (!a) return {};
    const d = A.aliasDescription(a);
    return { alias_id: a.id, alias_name: d.name, alias_extra: d.extra };
  }

  function fmt(iso) { try { return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch { return ''; } }

  const ASK_HELP = {
    secret: 'A confession it would only make to its oldest friend.',
    memory: 'A specific remembered scene, with details. It may invent a past event, so check it fits your backstory.',
    worry: 'What it is anxious about and who it touches.',
    desire: 'Something it wants and has never said.',
    dream: 'A dream or daydream it keeps returning to.',
    rumor: 'Gossip it has heard, and whether it believes it.',
  };
  function renderStarters() {
    const box = $('starters'); box.textContent = '';
    $('askHelp').textContent = ASK_HELP[lens] + ' Longer answers and more parts make a longer story (up to about 1,900 characters a part).';
    STARTERS.filter((x) => x[1] === lens).forEach(([label, , cat, q]) => {
      const b = el('button', 'chip' + (category === cat ? ' on' : ''), label);
      b.addEventListener('click', () => { category = cat; $('question').value = q; renderStarters(); $('question').focus(); });
      box.appendChild(b);
    });
  }

  const MODE_INFO = {
    private: ['The Kin starts thinking about it as its own realization, with no idea you know. Lasts up to a week.', 'About whom? (optional)', false],
    worry: ['It becomes a quiet worry: afraid this will come out. Put who it is afraid of finding out.', 'Afraid of who finding out?', false],
    desire: ['Something it secretly wants. Put who it involves, if anyone.', 'Involves who? (optional)', false],
    grudge: ['A simmering grudge. Put who it is against.', 'Against who?', false],
    rumor: ['Something it has heard and is not sure is true. Put who it is about.', 'About who?', false],
    known: ['The Kin is told someone found out, and will likely bring it up. Leave Who empty for you.', 'Who found out? (empty = you)', false],
    plant: ['For secrets it does not know yet. It is told as a hidden event it should not mention until the story brings it out (a text arrives, a time skip). The Kin decides when, so the timing is not exact, and it may sometimes mention it early. Lasts up to a week; tick "Keep fresh weekly" to hold it longer.', 'Involves who? (optional)', false],
    tease: ['It gets a vague sense that something is off, with no details. Good before a reveal.', 'Around who? (optional)', false],
    discover: ['It has just found out, and will react and likely bring it up. Tick "message me" to have it reach out first.', 'Involves who? (optional)', false],
    leak: ['Someone finds out, and the Kin is told. If the Kin knows the secret it will worry about what they do with it. If it doesn\'t know it yet, it only notices that person acting differently, and the secret itself is never told. The person is added to Who knows.', 'Who finds out?', false],
    retire: ['Takes back what the Kin was told, so it stops being on its mind.', '', true],
  };
  const bringMode = () => $('bringMode').value;
  function renderMode() {
    const [help, label, none] = MODE_INFO[bringMode()];
    $('modeHelp').textContent = help;
    $('target').placeholder = label; $('targetBox').classList.toggle('hidden', none);
    $('textBox').classList.toggle('hidden', none);
    $('reachOut').parentElement.classList.toggle('hidden', none);
    $('pin').parentElement.classList.toggle('hidden', none);
  }
  let lastFilled = '';
  function syncBring() {
    const one = selected.size === 1 ? data.items.find((it) => selected.has(it.id)) : null;
    const ta = $('bringText');
    ta.disabled = !one;
    const key = one ? one.id : '';
    if (key !== lastFilled) {
      lastFilled = key;
      ta.value = one ? ((one.told && one.told.text) || one.answer) : '';
      if (one && one.told && one.told.target) $('target').value = one.told.target;
      $('pin').checked = !!(one && one.pinned);
    }
    if (!one) ta.placeholder = 'Select one secret to edit its wording.';
  }

  async function save(ok) {
    if (!canSave) return false;
    try { await Kin.writeJSON(path(), data); if (ok) setStatus(ok, 'good'); return true; } catch { setStatus('Could not save that.', 'bad'); return false; }
  }

  const kinKnows = (it) => !['undiscovered', 'planted', 'teased', 'sealed'].includes(it.status);
  // Who knows this secret: the Kin (from its status) plus the people the user has named.
  function knowsRow(it) {
    const row = el('div', 'knows');
    const kn = (kinsList.find((k) => k.id === kinId) || {}).name || 'The Kin';
    row.appendChild(el('span', 'muted', 'Who knows: '));
    row.appendChild(el('span', 'chip small ' + (kinKnows(it) ? 'on' : ''), kinKnows(it) ? `${kn} ✓` : `${kn}: not yet`));
    (it.knows || []).forEach((n) => {
      const c = el('button', 'chip small', `${n} ×`); c.title = `Remove ${n}`;
      c.addEventListener('click', async (ev) => { ev.preventDefault(); it.knows = it.knows.filter((x) => x !== n); await save(); renderHistory(); });
      row.appendChild(c);
    });
    const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = '+ who knows'; inp.maxLength = 60; inp.className = 'knows-in'; inp.setAttribute('list', 'peopleList');
    const add = async () => {
      const v = inp.value.trim(); if (!v) return;
      if ((it.knows || []).some((n) => n.toLowerCase() === v.toLowerCase())) { inp.value = ''; return; }
      it.knows = [...(it.knows || []), v.slice(0, 60)]; await save(); renderHistory();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    inp.addEventListener('change', add);
    row.appendChild(inp);
    return row;
  }

  // ---------- Secrets she is keeping (private feed from the Relationships app) ----------
  const relDone = new Set();
  let relArmed = '';
  function renderRel() {
    const rel = data.rel || { items: [], looked: {} };
    const covered = rel.items.filter((x) => x.sealed && !(rel.looked || {})[x.id]).flatMap((x) => x.people || []);
    const hid = hiddenState ? H.cardsToShow(hiddenState, covered) : [];
    const box = $('relBox'); box.classList.toggle('hidden', !rel.items.length && !hid.length);
    const list = $('relList'); list.textContent = '';
    hid.forEach((p) => {
      const card = el('div', 'card');
      if (p.revealed) { card.appendChild(el('div', null, H.revealedLine(p))); list.appendChild(card); return; }
      card.appendChild(el('div', null, 'Someone she keeps private.'));
      card.appendChild(el('div', 'muted', 'Look is open: she knows you looked. Snoop is sneaky, and she might notice.'));
      const look = el('button', 'primary', 'Look'); look.addEventListener('click', () => hidDo(p.id, 'look'));
      const snoop = el('button', null, 'Snoop'); snoop.addEventListener('click', () => hidDo(p.id, 'snoop'));
      const r = el('div', 'row'); r.style.marginTop = '8px'; r.append(look, snoop); card.appendChild(r);
      list.appendChild(card);
    });
    rel.items.forEach((x) => {
      const card = el('div', 'card');
      if (x.sealed && !(rel.looked || {})[x.id]) {
        card.appendChild(el('div', null, 'Something she\'s keeping.'));
        const look = el('button', 'primary', 'Look'); look.addEventListener('click', () => relDo(x.id, 'revealed'));
        const r = el('div', 'row'); r.style.marginTop = '8px'; r.appendChild(look); card.appendChild(r);
      } else {
        const head = el('div', 'row'); head.appendChild(el('b', null, x.title || 'A secret'));
        if (x.ended) head.appendChild(el('span', 'badge b-warn', x.outcome || 'ended, never found out')); else if (x.stage) head.appendChild(el('span', 'badge b-warn', x.stage));
        card.appendChild(head);
        card.appendChild(el('div', 'muted', [x.category, x.people.length ? 'with ' + x.people.join(', ') : '', x.since ? 'since ' + x.since : ''].filter(Boolean).join(' · ')));
        card.appendChild(el('div', 'pre', x.text));
        const conf = el('button', 'primary', 'She confesses'); conf.addEventListener('click', () => relDo(x.id, 'confessed'));
        const tb = el('button', 'danger', relArmed === x.id ? 'Press again to take it back' : 'Take it back');
        tb.addEventListener('click', () => { if (relArmed === x.id) { relArmed = ''; relDo(x.id, 'taken_back'); } else { relArmed = x.id; renderRel(); setTimeout(() => { if (relArmed === x.id) { relArmed = ''; renderRel(); } }, 4000); } });
        const r = el('div', 'row'); r.style.marginTop = '8px'; r.append(conf, tb); card.appendChild(r);
      }
      list.appendChild(card);
    });
  }
  // People she keeps private (from Intimacy Tracker, only with "Also sync private story details"). A Look or Snoop here counts in every app.
  let hiddenState = null;
  async function loadHidden() {
    try { hiddenState = ((await Kin.readJSON(H.HIDDEN_FILE, null))?.kins || {})[kinId] || null; } catch { hiddenState = null; }
    renderRel();
  }
  async function hidDo(id, mode) {
    if (busy || !kinId) return;
    setBusy(true); setStatus('Working…', 'busy');
    const r = await Kin.action('reveal_hidden', { kin_id: kinId, id, mode });
    setBusy(false);
    await loadHidden(); setBusy(busy);
    setStatus(r.ok ? (r.summary || 'Done.') : (r.summary || 'Could not do that. Is "Also sync private story details" ticked?'), r.ok ? 'good' : 'bad');
  }
  // Runs the sync action (it reads the shared folder and passes back what was done). Fails soft.
  async function relDo(threadId, what) {
    if (busy || !kinId) return;
    setBusy(true); setStatus(what === 'confessed' ? 'She is working out how to say it…' : 'Working…', 'busy');
    const r = await Kin.action('relationships_sync', threadId ? { kin_id: kinId, thread_id: threadId, do: what } : { kin_id: kinId });
    setBusy(false);
    try { const d = await Kin.readJSON(path(), null); if (d && Array.isArray(d.items)) { if (what === 'confessed') { data = d; renderHistory(); } data.rel = d.rel || data.rel; } } catch { /* keep what is on screen */ }
    renderRel(); setBusy(busy);
    if (threadId) setStatus(r.ok ? (r.summary || 'Done.') : (r.summary || 'Could not do that.'), r.ok ? 'good' : 'bad');
    else if (!r.ok) setStatus('Could not reach the Relationships app.', 'warn');
    else setStatus('Ready. Pick a Kin and ask a question.', 'good');
  }
  function syncRel(force) {
    if (!kinId || busy || (!force && relDone.has(kinId))) return;
    relDone.add(kinId); loadHidden(); relDo('', '');
  }

  function renderHistory() {
    const list = $('history'); list.textContent = '';
    $('historyLabel').textContent = `History · ${data.items.length} secret${data.items.length === 1 ? '' : 's'}`;
    const all = $('allAliases').checked || !currentAlias();
    const shown = data.items.filter((it) => all || !it.alias_id || it.alias_id === aliasId);
    if (!shown.length) { list.appendChild(el('div', 'empty', data.items.length ? 'No secrets for this alias yet. Tick "All aliases" to see the rest.' : 'No secrets yet. Ask the first question above.')); }
    shown.forEach((it) => {
      const card = el('div', 'card' + (selected.has(it.id) ? ' sel' : ''));
      const top = el('label', 'inline');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = selected.has(it.id);
      cb.addEventListener('change', () => { cb.checked ? selected.add(it.id) : selected.delete(it.id); renderHistory(); syncBring(); setBusy(busy); });
      const body = el('div', 'grow');
      if (it.status === 'sealed') {
        const parent = data.items.find((x) => x.id === it.parent_id);
        body.appendChild(el('div', 'muted', `A deeper layer is sealed${parent ? ' under: "' + parent.answer.slice(0, 50).trim() + '…"' : ''}. It unlocks when that secret is brought back to the Kin.`));
        const un = el('button', 'link', 'Unlock now (peek)');
        un.addEventListener('click', async (ev) => { ev.preventDefault(); it.status = 'hidden'; it.unlocked_at = new Date().toISOString(); await save('Unlocked.'); renderHistory(); syncBring(); setBusy(busy); });
        body.appendChild(un);
      } else {
        (it.parts && it.parts.length > 1 ? it.parts : [it.answer]).forEach((p, i, arr) => {
          const d = el('div', 'pre', p); if (arr.length > 1) d.style.marginTop = i ? '6px' : '0'; body.appendChild(d);
        });
      }
      const kindTxt = it.lens && it.lens !== 'secret' ? it.lens + ' · ' : '';
      const partsTxt = it.parts && it.parts.length > 1 ? ` · ${it.parts.length} parts` : '';
      const meta = el('div', 'muted', `${it.kind === 'own' ? 'Written' : 'Asked'} ${fmt(it.asked_at)} · ${kindTxt}${it.category || 'secret'}${partsTxt}${it.alias_name ? ' · told to ' + it.alias_name : ''}${it.told && it.told.target ? ' · ' + it.told.target : ''}`);
      body.appendChild(meta);
      if (it.status !== 'sealed') body.appendChild(knowsRow(it));
      const q = el('details', 'muted'); q.appendChild(el('summary', null, 'Question')); q.appendChild(el('div', null, it.question));
      body.appendChild(q);
      const badges = el('div', 'stack');
      const [label, cls] = STATUS[it.status] || STATUS.hidden;
      badges.appendChild(el('span', 'badge ' + cls, label));
      if ((it.depth || 1) > 1) badges.appendChild(el('span', 'badge b-accent', `Layer ${it.depth}`));
      if (it.pinned) badges.appendChild(el('span', 'badge b-good', 'Weekly'));
      if (it.journal) badges.appendChild(el('span', 'badge b-good', 'Journal draft'));
      top.append(cb, body, badges);
      card.appendChild(top);
      list.appendChild(card);
    });
  }

  async function load() {
    if (!kinId) return;
    try {
      data = await Kin.readJSON(path(), { items: [] });
      if (!Array.isArray(data.items)) data = { items: [] };
      canSave = true;
      // Aliases folded together elsewhere (same name): point this Kin's secrets at the one that was kept.
      let moved = false;
      data.items.forEach((it) => { if (it.alias_id && idMap[it.alias_id]) { it.alias_id = idMap[it.alias_id]; moved = true; } });
      if (data.alias_id && idMap[data.alias_id]) { data.alias_id = idMap[data.alias_id]; moved = true; }
      if (data.alias_id && liveAliases().some((a) => a.id === data.alias_id)) aliasId = data.alias_id;
      if (moved) Kin.writeJSON(path(), data).catch(() => {});
      renderAliasPick(); renderPeopleHints();
    } catch (e) {
      canSave = false; data = { items: [] };
      setStatus('Could not read saved secrets. Nothing will be saved until it can.', 'bad');
    }
    [...selected].forEach((id) => { if (!data.items.some((it) => it.id === id)) selected.delete(id); });
    renderHistory(); renderRel(); lastFilled = '\0'; syncBring(); setBusy(busy);
    if (canSave) syncRel();
  }

  async function initKins(msg) {
    const incoming = (msg && Array.isArray(msg.kins)) ? msg.kins.filter((k) => k && k.id) : [];
    // The host re-sends 'kins' on other events; ignore empty or unchanged lists so the choice is never lost.
    if (!incoming.length && kinsList.length) return;
    if (kinsList.length && JSON.stringify(incoming.map((k) => [k.id, k.name])) === JSON.stringify(kinsList.map((k) => [k.id, k.name]))) return;
    kinsList = CH.sortKins(incoming);
    const current = msg && typeof msg.current === 'string' ? msg.current : '';
    const keep = kinsList.find((k) => k.id === kinId) ? kinId : (kinsList.find((k) => k.id === current) || kinsList[0] || {}).id || '';
    kinId = keep; chrome.setKins(kinsList, keep);
    if (!kinsList.length) setStatus('No Kin is attached yet. Open this app’s settings → Kins to add one.', 'warn');
    selected.clear(); await load();
  }

  async function sendQuestion() {
    const question = $('question').value.trim();
    if (!question || busy) return;
    setBusy(true); setStatus(Number($('parts').value) > 1 ? 'Asking in confidence… several parts, this can take a minute.' : 'Asking in confidence… this can take a few seconds.', 'busy');
    const r = await Kin.action('ask_secret', { ...aliasInfo(), kin_id: kinId, question, guard: Number($('guard').value), category, lens, length: $('length').value, parts: Number($('parts').value) });
    setBusy(false);
    if (r.ok) { $('question').value = ''; category = ''; renderStarters(); setStatus('Answer received, kept out of the Kin’s memory.', 'good'); await load(); }
    else setStatus(r.summary || 'The ask did not go through. Try again.', 'bad');
  }

  async function reveal() {
    if (!selected.size || busy) return;
    setBusy(true); setStatus('Sending…', 'busy');
    const mode = bringMode();
    const body = { alias_name: aliasInfo().alias_name, kin_id: kinId, ids: [...selected], mode, target: $('target').value.trim(), reach_out: $('reachOut').checked, pin: $('pin').checked };
    const one = selected.size === 1 ? data.items.find((it) => selected.has(it.id)) : null;
    const txt = $('bringText').value.trim();
    if (one && txt && mode !== 'retire') body.text = txt;
    const r = await Kin.action('reveal_secrets', body);
    setBusy(false);
    setStatus(r.ok ? (r.summary || 'Done.') : (r.summary || 'Could not send.'), r.ok ? 'good' : 'bad');
    if (r.ok) { selected.clear(); lastFilled = '\0'; await load(); }
  }

  async function goDeeper() {
    const one = selected.size === 1 ? data.items.find((it) => selected.has(it.id)) : null;
    if (!one || busy) return;
    const question = $('question').value.trim() || 'What is underneath that? What have you never said about it?';
    setBusy(true); setStatus('Going one layer deeper… this can take a few seconds.', 'busy');
    const r = await Kin.action('ask_secret', { ...aliasInfo(), kin_id: kinId, question, guard: Number($('guard').value), category: 'deeper', lens: one.lens || 'secret', length: $('length').value, parts: Number($('parts').value), parent_id: one.id });
    setBusy(false);
    if (r.ok) { $('question').value = ''; selected.clear(); lastFilled = '\0'; setStatus((r.summary || 'A deeper layer was saved.') + ' It is sealed until you bring this secret back to the Kin.', 'good'); await load(); }
    else setStatus(r.summary || 'The ask did not go through. Try again.', 'bad');
  }

  async function journal() {
    if (!selected.size || busy) return;
    const ids = [...selected].slice(0, 10);
    setBusy(true); setStatus('Writing journal drafts with the Kin (they are drafts only, you paste them into the journal)…', 'busy');
    const r = await Kin.action('journal_draft', { kin_id: kinId, ids });
    setBusy(false);
    if (!r.ok) return setStatus(r.summary || 'Could not draft.', 'bad');
    setStatus(r.summary || 'Drafts ready.', 'good');
    await load(); showDrafts(ids);
  }

  let draftIds = [];
  function showDrafts(ids) {
    draftIds = ids;
    const box = $('draftList'); box.textContent = '';
    data.items.filter((it) => ids.includes(it.id) && it.journal).forEach((it) => {
      const card = el('div', 'card stack');
      const t = document.createElement('input'); t.type = 'text'; t.value = it.journal.title; t.dataset.id = it.id; t.dataset.f = 'title';
      const k = document.createElement('input'); k.type = 'text'; k.value = (it.journal.keywords || []).join(', '); k.dataset.id = it.id; k.dataset.f = 'keywords';
      const e = document.createElement('textarea'); e.rows = 4; e.value = it.journal.entry; e.dataset.id = it.id; e.dataset.f = 'entry';
      const cp = el('button', '', 'Copy'); cp.addEventListener('click', () => copyText(draftText(card), cp));
      card.append(el('div', 'muted', 'Title'), t, el('div', 'muted', 'Keywords'), k, el('div', 'muted', 'Entry'), e, cp);
      box.appendChild(card);
    });
    $('drafts').classList.remove('hidden');
    $('drafts').scrollIntoView({ behavior: 'smooth' });
  }

  function draftText(root) {
    const v = (f) => (root.querySelector(`[data-f="${f}"]`) || {}).value || '';
    return `Title: ${v('title')}\nKeywords: ${v('keywords')}\n\n${v('entry')}`;
  }

  async function copyText(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {}
    if (!ok) { // clipboard API can be blocked in the frame: fall back to select + copy
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
    }
    const old = btn.textContent;
    btn.textContent = ok ? 'Copied' : 'Copy failed: select the text in the boxes instead';
    setTimeout(() => { btn.textContent = old; }, 2500);
  }

  function copyAll(btn) {
    const text = [...document.querySelectorAll('#draftList .card')].map(draftText).join('\n\n---\n\n');
    copyText(text, btn);
  }

  function collectDrafts() {
    document.querySelectorAll('#draftList [data-id]').forEach((n) => {
      const it = data.items.find((x) => x.id === n.dataset.id); if (!it || !it.journal) return;
      it.journal[n.dataset.f] = n.dataset.f === 'keywords' ? n.value.split(',').map((s) => s.trim()).filter(Boolean) : n.value;
    });
  }

  async function saveDrafts() {
    if (!canSave) return;
    collectDrafts();
    try { await Kin.writeJSON(path(), data); setStatus('Journal edits saved.', 'good'); } catch { setStatus('Could not save edits.', 'bad'); }
  }

  async function downloadDrafts() {
    collectDrafts();
    const text = data.items.filter((it) => draftIds.includes(it.id) && it.journal).map((it) =>
      `Title: ${it.journal.title}\nKeywords: ${(it.journal.keywords || []).join(', ')}\n\n${it.journal.entry}\n`).join('\n---\n\n');
    const r = await Kin.save('journal-drafts.txt', text);
    if (!r.ok) setStatus('Download is not available here; copy the text from the boxes instead.', 'warn');
  }

  async function addOwn() {
    const text = $('ownText').value.trim();
    if (!text || !canSave || busy) return;
    const unknown = $('ownUnknown').checked;
    data.items.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), question: '(written by you)', answer: text, parts: [text],
      kind: 'own', lens: 'secret', alias_id: aliasId || undefined, alias_name: (currentAlias() || {}).name, category: unknown ? 'undiscovered' : 'written', guard: 'friend',
      asked_at: new Date().toISOString(), status: unknown ? 'undiscovered' : 'hidden', journal: null,
      told: $('ownTarget').value.trim() ? { mode: '', target: $('ownTarget').value.trim(), text: '' } : null,
    });
    try { await Kin.writeJSON(path(), data); $('ownText').value = ''; $('ownTarget').value = ''; setStatus('Added to your history.', 'good'); }
    catch { data.items.shift(); setStatus('Could not save it.', 'bad'); }
    renderHistory(); setBusy(busy);
  }

  async function del() {
    if (!selected.size || !canSave || busy) return;
    if (!confirmDelete()) return;
    data.items = data.items.filter((it) => !selected.has(it.id));
    selected.clear();
    try { await Kin.writeJSON(path(), data); setStatus('Deleted.', 'good'); } catch { setStatus('Could not delete.', 'bad'); await load(); }
    renderHistory(); setBusy(false);
  }
  let armed = 0;
  function confirmDelete() { // no dialogs in the frame: press twice within 4 seconds
    if (Date.now() - armed < 4000) { armed = 0; $('del').textContent = 'Delete selected'; return true; }
    armed = Date.now(); $('del').textContent = 'Press again to delete';
    setTimeout(() => { if (armed && Date.now() - armed >= 4000) { armed = 0; $('del').textContent = 'Delete selected'; } }, 4100);
    return false;
  }

  $('allAliases').addEventListener('change', renderHistory);
  $('txCopy').addEventListener('click', txCopy);
  $('txPaste').addEventListener('click', txPaste);
  T.listenForPaste(importTransfer);
  $('aliasGrid').addEventListener('click', (e) => AT.aliasTabEvent(e, aliasCtx));
  $('aliasGrid').addEventListener('change', (e) => AT.aliasTabEvent(e, aliasCtx));
  $('send').addEventListener('click', sendQuestion);
  $('question').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendQuestion(); } });
  $('bringMode').addEventListener('change', renderMode);
  $('lens').addEventListener('change', (e) => { lens = e.target.value; category = ''; renderStarters(); });
  $('ownAdd').addEventListener('click', addOwn);
  $('reveal').addEventListener('click', reveal);
  $('journal').addEventListener('click', journal);
  $('relCheck').addEventListener('click', () => syncRel(true));
  $('deeper').addEventListener('click', goDeeper);
  $('copyAll').addEventListener('click', (e) => copyAll(e.target));
  $('del').addEventListener('click', del);
  $('selectAll').addEventListener('click', () => { data.items.forEach((it) => selected.add(it.id)); renderHistory(); syncBring(); setBusy(busy); });
  $('clearSel').addEventListener('click', () => { selected.clear(); renderHistory(); syncBring(); setBusy(busy); });
  $('saveDrafts').addEventListener('click', saveDrafts);
  $('downloadDrafts').addEventListener('click', downloadDrafts);
  $('closeDrafts').addEventListener('click', () => $('drafts').classList.add('hidden'));

  // Sync between apps (the sync server): the card, the sharing boxes, and applying what other apps sent.
  const panel = SP.makePanel({
  syncWhat: 'your characters (aliases), which of your Kins know each one, the people in your Kins\' lives, and who each person is to her (one label like Parent or Colleague)',
    extras: {
      label: 'Also sync private story details',
      what: 'Takes in your Kins\' hidden storylines (affairs and other secrets) from the Relationships app through the sync server, and sends back what you do with them here (looked, confessed, taken back). If you also tick the matching box in Intimacy Tracker, the people she keeps private come here too, still covered until you Look or Snoop.',
      benefit: 'Hidden storylines can surface as secrets here, and what you decide comes back to Relationships.',
      risk: 'The one-word feelings Intimacy Tracker sends for your people (like Friend or Wary, never her sentences) pass through too. These details pass through the maker\'s server. They are scrambled with your key, but anyone who has your key could read them. Her private people are sent as names only, and only when the Intimacy Tracker box is ticked as well. Dates of encounters and log entries are never sent. The box below this one, off by default, is the only thing that sends words of your own secrets. Off, they stay on your device.',
    },
    onChange: (on) => { const b = $('txBox'), n = $('txSyncNote'); if (b) b.classList.toggle('hidden', !!on); if (n) n.classList.toggle('hidden', !on); },
    read: (f, fb) => Kin.readJSON(f, fb).catch(() => fb), write: (f, v) => Kin.writeJSON(f, v).catch(() => {}),
    kins: () => kinsList, kinId: () => kinId, toast: (t) => txStatus(t, 'good'),
    runAction: (n) => Kin.action(n, {}).catch(() => ({ ok: false })), importText: (t) => importTransfer(t), replacedBy: (c) => SP.replacedBy(circles, c),
  });
  const drawSync = () => { SP.drawPanel(panel, $('syncHost')); drawClues(); };
  // Opt-in, off by default, and only while "Also sync private story details" is ticked: Random Events may turn the first
  // words of secrets you typed yourself into a clue.
  async function drawClues() {
    const host = $('clueHost'); if (!host) return;
    const on = (await Kin.readJSON('clue-settings.json', null).catch(() => null))?.clues === true;
    const allowed = panel.sharing && panel.sharing.extras === true;
    host.innerHTML = '';
    const lab = el('label', 'row'); const box = el('input'); box.type = 'checkbox'; box.checked = on; box.disabled = !allowed;
    lab.append(box, el('b', null, ' Let Random Events make clues from secrets I wrote myself'));
    host.appendChild(lab);
    host.appendChild(el('div', 'muted', 'Off by default, and only works while "Also sync private story details" is ticked above. When on, the first 100 characters of each secret you typed yourself (up to 5 per Kin, only ones not yet out in the open, never her confessions or answers she gave) go to Random Events through the sync server. Random Events can then suggest a small clue, such as a hotel keycard on the coffee table, that points at it without saying it. Benefit: your own secrets can leave traces in her life. Risk: those words pass through the maker\'s server, scrambled with your key, and anyone who has your key could read them. Switching it off sends an empty list so nothing stays there.'));
    box.addEventListener('change', async () => { await Kin.writeJSON('clue-settings.json', { clues: box.checked }).catch(() => {}); setStatus(box.checked ? 'Saved. Press Sync now to send.' : 'Saved. Press Sync now to clear what was sent.', 'good'); });
  }
  const startSync = async () => { await SP.loadPanel(panel); drawSync(); if (panel.key && (await SP.applyInbox(panel))) drawSync(); };

  renderStarters(); renderMode(); setBusy(false);
  setStatus('Ready. Pick a Kin and ask a question.', 'good');
  Kin.onKins(initKins);
  syncAliases().then(() => { renderAliasPick(); renderAliasList(); renderPeopleHints(); }).then(() => Kin.kins()).then(initKins).then(startSync);
})();
