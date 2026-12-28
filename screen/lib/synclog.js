// The small log every Kin app keeps of what it said to the sync server (and of any status too long for the pill).
// It lives in sync/log.json as { lines: [{ at, t }] } and never holds more than the newest 50 lines: adding one drops the oldest.
// The run code (src/sync.js) and the screen both write it. Keep this file identical in every app.

export const LOG_FILE = 'sync/log.json';
export const LOG_MAX = 50;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The log with one more line at the end, cut to the newest LOG_MAX. Pure. */
export function addLine(log, text, now = new Date().toISOString()) {
  const lines = (Array.isArray(log?.lines) ? log.lines : []).filter((l) => l && typeof l.t === 'string');
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (t) lines.push({ at: now, t });
  return { lines: lines.slice(-LOG_MAX) };
}

/** Writes lines through the app's own read(path, fallback) and write(path, value). One at a time, never throws. */
export function makeLogger(read, write) {
  let chain = Promise.resolve();
  return {
    add(text) {
      chain = chain.then(async () => { try { await write(LOG_FILE, addLine(await read(LOG_FILE, null), text)); } catch { /* a log must never break the app */ } });
      return chain;
    },
    load: async () => { try { return await read(LOG_FILE, null); } catch { return null; } },
  };
}

const when = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

/** The lines as HTML for the log box: oldest first, so the newest sit at the bottom where the box opens scrolled to. */
export function linesHtml(log) {
  const lines = Array.isArray(log?.lines) ? log.lines : [];
  return lines.length
    ? lines.map((l) => `<div class="logline" title="${esc(l.t)}"><span class="logt">${esc(when(l.at))}</span>${esc(l.t)}</div>`).join('')
    : '<div class="none">Nothing yet. Lines appear here when this app talks to the sync server.</div>';
}

/** The card for the bottom of Settings. The pill at the top of every app opens it. */
export function logCardHtml(log) {
  return `<div class="card" id="logCard"><h2>Server log</h2>
    <p class="small muted">The last 10 lines of what this app has said to the sync server, and any status too long for the pill. Scroll up for older ones (the newest 50 are kept, then the oldest drop off).</p>
    <div class="logbox" id="logBox" tabindex="0" role="log">${linesHtml(log)}</div>
    <p><button data-log-refresh>Refresh</button></p></div>`;
}

/** Fills the log box from the file and scrolls it to the newest line. */
export async function fillLog(logger, root = document) {
  const box = root.querySelector('#logBox');
  if (!box) return;
  box.innerHTML = linesHtml(await logger.load());
  box.scrollTop = box.scrollHeight;
}
