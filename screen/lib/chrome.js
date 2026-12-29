// The header every Kin app shares: title, status pill, "Working Kin" and "My alias" pickers, and the tab bar.
// Also the "How to use" tab. Keep this file identical in every app.

import { assignedTo } from './aliases.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const low = (s) => String(s || '').trim().toLowerCase();

export const MY_ALIAS_FILE = 'my-alias.json';

/** Kins A to Z by name (first name first), case ignored. */
export const sortKins = (list) => [...(Array.isArray(list) ? list : [])].filter((k) => k && k.id)
  .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }));

/** Aliases A to Z, deleted ones left out. */
export const sortAliases = (list) => [...(Array.isArray(list) ? list : [])].filter((a) => a && a.id && !a.deleted && a.name)
  .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }));

/** Builds the header into `host` (a <header class="top">). Returns controls the app calls as things change. */
/** The pill shows at most this many characters; longer text is cut with … and goes to the log instead. */
export const PILL_MAX = 40;
export function shortStatus(text, max = PILL_MAX) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function mountChrome({ host, title, tabs, tab, onTab, onKin, onAlias, onLog }) {
  host.innerHTML = `<div class="hdr">
    <div class="hdr-top">
      <div class="hdr-id"><h1>${esc(title)}</h1><span class="statpill off" id="chromeStatus" role="button" tabindex="0" aria-live="polite" title="Open the log"><i></i><span>Starting…</span></span></div>
      <div class="picks">
        <label class="pick" id="kinPickWrap"><span>Working Kin:</span><select id="kinPick" aria-label="Working Kin"></select></label>
        <label class="pick" id="aliasPickWrap"><span>My alias:</span><select id="aliasPick" aria-label="My alias"></select></label>
      </div>
    </div>
    <nav class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" data-tab="${esc(id)}" aria-selected="${id === tab}">${esc(label)}</button>`).join('')}</nav>
  </div>`;
  const kinSel = host.querySelector('#kinPick'), aliasSel = host.querySelector('#aliasPick'), pill = host.querySelector('#chromeStatus');
  const tabBtns = [...host.querySelectorAll('.tabs [data-tab]')];
  host.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    setTab(b.dataset.tab);
    if (onTab) onTab(b.dataset.tab);
  });
  // Clicking the pill opens Settings and scrolls to the server log, where the details are.
  const openLog = () => {
    if (!tabs.some(([id]) => id === 'settings')) return;
    setTab('settings');
    if (onTab) onTab('settings');
    let tries = 0;
    const look = () => {
      const card = document.getElementById('logCard');
      if (card) { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1600); } else if (++tries < 20) setTimeout(look, 150);
    };
    setTimeout(look, 60);
  };
  pill.addEventListener('click', openLog);
  pill.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLog(); } });
  let lastLogged = '';
  kinSel.addEventListener('change', () => onKin && onKin(kinSel.value));
  aliasSel.addEventListener('change', () => onAlias && onAlias(aliasSel.value));
  function setTab(id) { tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id))); }
  return {
    setTab,
    /** Fills "Working Kin:". `selected` is the id to show; returns the sorted list. */
    setKins(list, selected) {
      const kins = sortKins(list);
      kinSel.innerHTML = kins.map((k) => `<option value="${esc(k.id)}">${esc(k.name || k.id)}</option>`).join('') || '<option value="">No Kin attached</option>';
      kinSel.disabled = kins.length < 2;
      if (selected && kins.some((k) => k.id === selected)) kinSel.value = selected;
      return kins;
    },
    /** Fills "My alias:" from the live aliases; `selected` is the chosen alias id. With a kinId, only the aliases that Kin knows
     *  are offered (see the Aliases tab). Returns the id that is showing. */
    setAliases(list, selected, kinId = '') {
      const live = sortAliases(list).filter((a) => !kinId || assignedTo(a, kinId));
      aliasSel.innerHTML = live.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('') || '<option value="">None yet</option>';
      aliasSel.disabled = live.length < 2;
      const id = live.some((a) => a.id === selected) ? selected : (live[0] || {}).id || '';
      if (id) aliasSel.value = id;
      return id;
    },
    /** level: ok (green), busy (purple, pulsing), wait (amber), bad (red), off (grey). */
    setStatus(level, text) {
      pill.className = `statpill ${['ok', 'busy', 'wait', 'bad', 'off'].includes(level) ? level : 'off'}`;
      const full = String(text || '').replace(/\s+/g, ' ').trim(), short = shortStatus(full);
      pill.querySelector('span').textContent = short;
      pill.title = full === short ? 'Open the log' : `${full} (click for the log)`;
      // Text too long for the pill is kept in the log so none of it is lost (busy text is brief, so it is skipped).
      if (short !== full && level !== 'busy' && onLog && full !== lastLogged) { lastLogged = full; try { onLog(`Status: ${full}`); } catch { /* the log is not ready yet */ } }
    },
  };
}

/** Shows only the pane whose data-pane matches `id` (for apps that have panes in their page). */
export function showPane(id, root = document) {
  root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== id; });
}

const SUITE = [
  ['random-events', 'Random Events', 'Surprise events dropped into your chats, with History recaps.'],
  ['secrets-secrets', 'Secrets, Secrets', 'Ask for secrets, memories, worries and dreams, and bring them back.'],
  ['other-life', 'The Other Life of a Kin', 'The people in your Kin\'s life and a daily diary of what they\'re up to.'],
  ['relationships', 'Relationships', 'A timeline of life between chats: jobs, moods, new people.'],
  ['intimacy-tracker', 'Intimacy Tracker', 'A private log and trends of encounters and memories.'],
];

/** The "How to use" tab. `app` is this app's id; `basics` and `tips` are lists of short HTML-free sentences. */
export function howToHtml({ app, name, basics, tips }) {
  const li = (a) => a.map((t) => `<li>${esc(t)}</li>`).join('');
  return `<div class="howto"><div class="cols"><div>
    <div class="card"><h2>How to use ${esc(name)}</h2><ol>${li(basics)}</ol>
      <p class="small muted">At the top: <b>Working Kin</b> is who this app is working with right now. <b>My alias</b> is who you are chatting as. The coloured pill shows what is happening: green is fine, purple is working, amber is waiting for you, red needs attention. Tap it to open the log at the bottom of Settings, which has the details (you can filter it by a Kin's name). Settings is also where sync lives in every app.</p></div>
    <div class="card"><h2>Getting the most out of ${esc(name)}</h2><ul>${li(tips)}</ul></div></div>
    <div class="card"><h2>These apps work together</h2>
      <p>${esc(name)} is one of a set of Kin apps that share the same people, aliases and Kins. Add someone in one app and the others can know about them too. Turn on sync (one key, pasted into each app) and it happens by itself, or use Copy everything and Paste, found under Settings.</p>
      <div class="suite">${SUITE.map(([id, n, d]) => `<div class="${id === app ? 'me' : ''}"><b>${esc(n)}</b>${esc(d)}</div>`).join('')}</div>
      <p class="small muted">To move to another app, close this one and open it from Kindroid Apps (or from a Kin's chat). Apps cannot open each other. If you open an app from a Kin's chat or settings, it starts on that Kin.</p></div>
  </div></div>`;
}
