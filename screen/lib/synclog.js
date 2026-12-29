// The app's log: what it did (runs, asks and tells, saves, errors) and what it said to the sync server.
// It lives in sync/log.json as { max, lines: [{ at, t, kin?, bad?, hid? }] } and keeps the newest `max` lines (500 unless changed).
// `kin` is the Kin's name when a line is about one Kin only; a line about several Kins (or the whole app) has none.
// `hid` marks a line that touches something hidden or secret. It is logged in full (this is for finding faults), and the
// screen covers it by default: the parts wrapped in COVER_OPEN/COVER_CLOSE (names, text) show as a fixed block. Typing in the filter and Copy work on what is shown, so a covered name can't be searched for.
// The run code (src/runlog.js) and the screen both write it. Keep this file identical in every app.

export const LOG_FILE = 'sync/log.json';
export const LOG_MAX = 500; // the default number of lines kept
export const LOG_MIN = 20;
export const LOG_CAP = 2000;
export const LOG_ROWS = 10; // lines the box shows at once; scroll for the rest
export const HID_TAG = '🔒'; // starts every line that touches something hidden
export const COVER_OPEN = '⟦';
export const COVER_CLOSE = '⟧';
export const BLOCK = '••••••'; // what a covered name or piece of text shows as (always the same length)
/** Wraps a piece of private text (a name, a secret) so the screen can cover it. */
export const cov = (x) => `${COVER_OPEN}${String(x ?? '').replace(/[⟦⟧]/g, '')}${COVER_CLOSE}`;
export const clampMax = (n) => { const v = Math.round(Number(n)); return Number.isFinite(v) ? Math.min(LOG_CAP, Math.max(LOG_MIN, v)) : LOG_MAX; };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tidy = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** A clean line, or null when there is nothing to say. Pure. */
export function makeLine(text, { kin, bad, hid, at } = {}) {
  const t = tidy(text, 300);
  if (!t) return null;
  const line = { at: at || new Date().toISOString(), t };
  const k = tidy(kin, 60);
  if (k) line.kin = k;
  if (bad) line.bad = true;
  if (hid) line.hid = true;
  return line;
}

const valid = (l) => l && typeof l.t === 'string' && l.t;

/** The log with these lines added at the end, cut to the newest LOG_MAX. Pure. */
export function addLines(log, lines) {
  const old = (Array.isArray(log?.lines) ? log.lines : []).filter(valid);
  const max = clampMax(log?.max ?? LOG_MAX);
  return { max, lines: [...old, ...(lines || []).filter(valid)].slice(-max) };
}

/** The log with one more line at the end. Pure. */
export function addLine(log, text, now = new Date().toISOString(), opts = {}) {
  const l = makeLine(text, { ...opts, at: now });
  return addLines(log, l ? [l] : []);
}

/** What a line says as it is shown: covered lines hide what is wrapped (or all of it when nothing is). The Kin's name stays readable. */
export function shownText(l, covered = true) {
  const t = String(l.t);
  if (!l.hid || !covered) return t.replace(/[⟦⟧]/g, '');
  return t.replace(/⟦[^⟧]*⟧?/g, BLOCK); // only what was wrapped is covered
}

/** A whole line as shown and as the filter sees it: "🔒 Abella: Looked at ██████". */
export const lineText = (l, covered = true) => `${l.hid ? `${HID_TAG} ` : ''}${l.kin ? `${l.kin}: ` : ''}${shownText(l, covered)}`;

/** What the filter box and the Problems-only box leave showing. Typing a name keeps only that Kin's lines. Pure. */
export function filterLines(lines, { query = '', problems = false, covered = true } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (Array.isArray(lines) ? lines : []).filter((l) => valid(l) && (!problems || l.bad) && (!q || lineText(l, covered).toLowerCase().includes(q)));
}

const when = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }); };

/** The lines as plain text for pasting into a chat: one per line, time first. */
export const copyText = (lines, { covered = true } = {}) => (lines || []).map((l) => `${when(l.at)}  ${l.bad ? '[problem] ' : ''}${lineText(l, covered)}`).join('\n');

/** The lines as HTML for the log box: oldest first, so the newest sit at the bottom where the box opens scrolled to. */
export function linesHtml(lines, { filtered = false, covered = true } = {}) {
  return lines.length
    ? lines.map((l) => `<div class="logline${l.bad ? ' bad' : ''}${l.hid ? ' hid' : ''}" title="${esc(lineText(l, covered))}"><span class="logt">${esc(when(l.at))}</span>${l.hid ? `<span class="logh">${HID_TAG}</span> ` : ''}${l.kin ? `<b class="logk">${esc(l.kin)}</b> ` : ''}${esc(shownText(l, covered))}</div>`).join('')
    : `<div class="none">${filtered ? 'No lines match.' : 'Nothing yet. Lines appear here when this app runs or talks to the sync server.'}</div>`;
}

// What the person has set on the card in this session. The app redraws Settings often (every status change), so the
// card must not forget it: it is only lost when the app is closed, and then Cover hidden info starts ticked again.
const ui = { cover: true, query: '', problems: false };
const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The card for the bottom of Settings. The pill at the top of every app opens it. */
export function logCardHtml() {
  return `<div class="card" id="logCard">
    <div class="loghead"><h2>Log:</h2><input type="search" id="logFilter" placeholder="Filter, e.g. a Kin's name" aria-label="Filter the log" autocomplete="off" value="${attr(ui.query)}"></div>
    <p class="small muted">Everything this app does: runs, questions to your Kins, saves, problems, and what it says to the sync server. A line about one Kin starts with her name; type a name to see only her lines. A line that touches something hidden or secret starts with ${HID_TAG}; its names and text stay covered while "Cover hidden info" is ticked (it ticks itself again each time you open the app).</p>
    <div class="logbox" id="logBox" tabindex="0" role="log"></div>
    <div class="logopts">
      <label><input type="checkbox" id="logCover"${ui.cover ? ' checked' : ''}> Cover hidden info</label>
      <label><input type="checkbox" id="logBad"${ui.problems ? ' checked' : ''}> Problems only</label>
      <label>Keep <input type="number" id="logMax" min="${LOG_MIN}" max="${LOG_CAP}" step="50" value="${LOG_MAX}"> lines</label>
      <button data-log-copy>Copy</button> <button data-log-clear>Clear log</button> <button data-log-refresh>Refresh</button>
      <span class="small muted" id="logCount"></span>
    </div>
    <div id="logCopyBox" hidden><p class="small muted">Your browser would not copy by itself. Select all of this and copy it:</p><textarea id="logCopyText" rows="6" readonly></textarea></div></div>`;
}

/** The options as they are now. */
export const logOptions = (root) => {
  const f = root.querySelector('#logFilter'), b = root.querySelector('#logBad'), c = root.querySelector('#logCover');
  if (f) ui.query = f.value;
  if (b) ui.problems = b.checked;
  if (c) ui.cover = c.checked;
  return { query: ui.query, problems: ui.problems, covered: ui.cover };
};

/** Fills the box from the lines, applying the filter and the cover, and scrolls it to the newest line. */
export function showLog(root, lines) {
  const box = root.querySelector('#logBox');
  if (!box) return [];
  const o = logOptions(root);
  const shown = filterLines(lines, o);
  box.innerHTML = linesHtml(shown, { filtered: !!(o.query.trim() || o.problems), covered: o.covered });
  box.scrollTop = box.scrollHeight;
  const n = root.querySelector('#logCount');
  if (n) n.textContent = lines.length ? `${shown.length} of ${lines.length} lines` : '';
  return shown;
}

async function copyOut(root, text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) return true;
  } catch { /* fall through */ }
  const host = root.querySelector('#logCopyBox'), ta = root.querySelector('#logCopyText');
  if (host && ta) { ta.value = text; host.hidden = false; ta.focus(); ta.select(); }
  return false;
}

/** Loads the log into the card and wires the filter, the cover, Problems only, Keep N lines, Copy, Clear and Refresh. */
export async function fillLog(logger, root = document, toast = () => {}) {
  let lines = [];
  let max = LOG_MAX;
  const maxIn = root.querySelector('#logMax');
  const load = async () => {
    const l = await logger.load();
    lines = (Array.isArray(l?.lines) ? l.lines : []).filter(valid);
    max = clampMax(l?.max ?? LOG_MAX);
    if (maxIn && document.activeElement !== maxIn) maxIn.value = max;
    return showLog(root, lines);
  };
  const redraw = () => showLog(root, lines);
  root.querySelector('#logFilter')?.addEventListener('input', redraw);
  root.querySelector('#logBad')?.addEventListener('change', redraw);
  root.querySelector('#logCover')?.addEventListener('change', redraw);
  root.querySelector('[data-log-refresh]')?.addEventListener('click', load);
  maxIn?.addEventListener('change', async () => {
    max = clampMax(maxIn.value); maxIn.value = max;
    lines = lines.slice(-max);
    await logger.save({ max, lines });
    redraw();
    toast(`Keeping the newest ${max} lines.`);
  });
  root.querySelector('[data-log-copy]')?.addEventListener('click', async () => {
    const shown = redraw();
    if (!shown.length) return toast('Nothing to copy.');
    toast((await copyOut(root, copyText(shown, { covered: logOptions(root).covered }))) ? `Copied ${shown.length} line${shown.length === 1 ? '' : 's'}.` : 'Select the text below and copy it.');
  });
  const clear = root.querySelector('[data-log-clear]');
  let armed = null;
  clear?.addEventListener('click', async () => {
    if (!armed) { clear.textContent = 'Click again to clear'; armed = setTimeout(() => { armed = null; clear.textContent = 'Clear log'; }, 4000); return; }
    clearTimeout(armed); armed = null; clear.textContent = 'Clear log';
    lines = [];
    await logger.save({ max, lines });
    redraw();
    toast('Log cleared.');
  });
  await load();
}

/** Writes lines through the app's own read(path, fallback) and write(path, value). One at a time, never throws. */
export function makeLogger(read, write) {
  let chain = Promise.resolve();
  return {
    add(text, opts) {
      chain = chain.then(async () => { try { await write(LOG_FILE, addLine(await read(LOG_FILE, null), text, undefined, opts)); } catch { /* a log must never break the app */ } });
      return chain;
    },
    save(log) {
      chain = chain.then(async () => { try { await write(LOG_FILE, { max: clampMax(log.max), lines: (log.lines || []).filter(valid).slice(-clampMax(log.max)) }); } catch { /* a log must never break the app */ } });
      return chain;
    },
    load: async () => { try { return await read(LOG_FILE, null); } catch { return null; } },
  };
}
