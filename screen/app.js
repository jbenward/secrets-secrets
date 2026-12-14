(function () {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  const STARTERS = [
    ['Fears', 'fears', 'What is something you are secretly afraid of that you have never admitted to anyone?'],
    ['Regrets', 'regrets', 'What is something you have done that you have never told anyone about?'],
    ['Embarrassing', 'embarrassing', 'What is the most embarrassing thing that ever happened to you that nobody knows about?'],
    ['Crushes', 'crushes', 'Do you have a secret crush on anyone? Who, and why?'],
    ['Ideal partner', 'ideal', 'Describe your ideal partner, honestly, including the parts you would be embarrassed to say out loud.'],
    ['About me', 'about me', 'How do you really feel about the person you chat with every day? Be completely honest.'],
    ['Surprise me', 'surprise', 'What is the one thing you most hope nobody ever finds out about you?'],
  ];
  const STATUS = {
    hidden: ['Hidden', 'b-hidden'], realized: ['Realized', 'b-accent'], revealed: ['You know', 'b-warn'],
  };

  let kinsList = [];
  let kinId = '';
  let data = { items: [] };
  let canSave = false;
  const selected = new Set();
  let mode = 'private';
  let category = '';
  let busy = false;

  function setStatus(text, kind) { $('statusText').textContent = text; $('statusDot').className = 'dot ' + (kind || ''); }
  function setBusy(b) {
    busy = b;
    ['send', 'reveal', 'journal', 'del'].forEach((id) => { $(id).disabled = b || (id !== 'send' && !selected.size) || (!canSave && id !== 'send'); });
    $('send').disabled = b || !kinId;
  }
  const path = () => `secrets/${kinId}.json`;

  function fmt(iso) { try { return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch { return ''; } }

  function renderStarters() {
    const box = $('starters'); box.textContent = '';
    STARTERS.forEach(([label, cat, q]) => {
      const b = el('button', 'chip' + (category === cat ? ' on' : ''), label);
      b.addEventListener('click', () => { category = cat; $('question').value = q; renderStarters(); $('question').focus(); });
      box.appendChild(b);
    });
  }

  function renderMode() {
    $('modePrivate').classList.toggle('on', mode === 'private');
    $('modeKnown').classList.toggle('on', mode === 'known');
    $('modeHelp').textContent = mode === 'private'
      ? 'The Kin starts thinking about it on its own, with no idea you know. Lasts about a week; journal it to keep it.'
      : 'The Kin is told you found out, and will likely bring it up with you.';
  }

  function renderHistory() {
    const list = $('history'); list.textContent = '';
    $('historyLabel').textContent = `History · ${data.items.length} secret${data.items.length === 1 ? '' : 's'}`;
    if (!data.items.length) { list.appendChild(el('div', 'empty', 'No secrets yet. Ask the first question above.')); }
    data.items.forEach((it) => {
      const card = el('div', 'card' + (selected.has(it.id) ? ' sel' : ''));
      const top = el('label', 'inline');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = selected.has(it.id);
      cb.addEventListener('change', () => { cb.checked ? selected.add(it.id) : selected.delete(it.id); renderHistory(); setBusy(busy); });
      const body = el('div', 'grow');
      body.appendChild(el('div', null, it.answer));
      const meta = el('div', 'muted', `Asked ${fmt(it.asked_at)}${it.category ? ' · ' + it.category : ''}`);
      body.appendChild(meta);
      const q = el('details', 'muted'); q.appendChild(el('summary', null, 'Question')); q.appendChild(el('div', null, it.question));
      body.appendChild(q);
      const badges = el('div', 'stack');
      const [label, cls] = STATUS[it.status] || STATUS.hidden;
      badges.appendChild(el('span', 'badge ' + cls, label));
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
    } catch (e) {
      canSave = false; data = { items: [] };
      setStatus('Could not read saved secrets. Nothing will be saved until it can.', 'bad');
    }
    [...selected].forEach((id) => { if (!data.items.some((it) => it.id === id)) selected.delete(id); });
    renderHistory(); setBusy(busy);
  }

  async function initKins(msg) {
    const incoming = (msg && Array.isArray(msg.kins)) ? msg.kins.filter((k) => k && k.id) : [];
    // The host re-sends 'kins' on other events; ignore empty or unchanged lists so the choice is never lost.
    if (!incoming.length && kinsList.length) return;
    if (kinsList.length && JSON.stringify(incoming.map((k) => [k.id, k.name])) === JSON.stringify(kinsList.map((k) => [k.id, k.name]))) return;
    kinsList = incoming;
    const sel = $('kin'); sel.textContent = '';
    kinsList.forEach((k) => { const o = el('option', null, k.name); o.value = k.id; sel.appendChild(o); });
    const current = msg && typeof msg.current === 'string' ? msg.current : '';
    const keep = kinsList.find((k) => k.id === kinId) ? kinId : (kinsList.find((k) => k.id === current) || kinsList[0] || {}).id || '';
    kinId = keep; sel.value = keep;
    if (!kinsList.length) setStatus('No Kin is attached yet. Open this app’s settings → Kins to add one.', 'warn');
    selected.clear(); await load();
  }

  async function sendQuestion() {
    const question = $('question').value.trim();
    if (!question || busy) return;
    setBusy(true); setStatus('Asking in confidence… this can take a few seconds.', 'busy');
    const r = await Kin.action('ask_secret', { kin_id: kinId, question, guard: Number($('guard').value), category });
    setBusy(false);
    if (r.ok) { $('question').value = ''; category = ''; renderStarters(); setStatus('Answer received, kept out of the Kin’s memory.', 'good'); await load(); }
    else setStatus(r.summary || 'The ask did not go through. Try again.', 'bad');
  }

  async function reveal() {
    if (!selected.size || busy) return;
    setBusy(true); setStatus('Sending…', 'busy');
    const r = await Kin.action('reveal_secrets', { kin_id: kinId, ids: [...selected], mode });
    setBusy(false);
    setStatus(r.ok ? (r.summary || 'Sent.') : (r.summary || 'Could not send.'), r.ok ? 'good' : 'bad');
    if (r.ok) { selected.clear(); await load(); }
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

  $('kin').addEventListener('change', async (e) => { kinId = e.target.value; selected.clear(); $('drafts').classList.add('hidden'); await load(); });
  $('send').addEventListener('click', sendQuestion);
  $('question').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendQuestion(); } });
  $('modePrivate').addEventListener('click', () => { mode = 'private'; renderMode(); });
  $('modeKnown').addEventListener('click', () => { mode = 'known'; renderMode(); });
  $('reveal').addEventListener('click', reveal);
  $('journal').addEventListener('click', journal);
  $('copyAll').addEventListener('click', (e) => copyAll(e.target));
  $('del').addEventListener('click', del);
  $('selectAll').addEventListener('click', () => { data.items.forEach((it) => selected.add(it.id)); renderHistory(); setBusy(busy); });
  $('clearSel').addEventListener('click', () => { selected.clear(); renderHistory(); setBusy(busy); });
  $('saveDrafts').addEventListener('click', saveDrafts);
  $('downloadDrafts').addEventListener('click', downloadDrafts);
  $('closeDrafts').addEventListener('click', () => $('drafts').classList.add('hidden'));

  renderStarters(); renderMode(); setBusy(false);
  Kin.onKins(initKins);
  Kin.kins().then(initKins);
})();
