// The "Sync between apps" card, the same in every app that syncs. Pure: returns HTML text; the app wires the buttons.
import { normalizeKey } from './synckey.js';

export const SYNC_HOST = 'kin-sync.kinapps-sync.workers.dev';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function syncCard(key, { reveal = false, what = 'what your apps share' } = {}) {
  const k = normalizeKey(key);
  const body = k
    ? `<p><b>Sync is on for this app.</b> Your sync key:</p>
       <p><code class="synckey">${reveal ? esc(k) : '•••••-•••••-•••••-•••••-•••••'}</code></p>
       <p><button data-sync-show>${reveal ? 'Hide key' : 'Show key'}</button> <button data-sync-forget>Stop syncing here</button></p>
       <p class="small muted">To sync another app, open its Sync card and paste this key in. Keep it safe: if every copy is lost, nobody can get it back, and you would start a new one.</p>`
    : `<p>Sync lets your apps pass ${esc(what)} to each other without copy and paste.</p>
       <p><button data-sync-make>Make a sync key</button></p>
       <p class="small muted">Already made one in another app? Paste it here:</p>
       <p><input id="syncIn" placeholder="ABCDE-FGHJK-MNPQR-STVWX-YZ234" autocomplete="off" size="34"> <button data-sync-use>Use this key</button></p>`;
  return `<div class="card"><h2>Sync between apps</h2>${body}
    <p class="small muted">What goes over is scrambled with your key before it leaves, so the server (${esc(SYNC_HOST)}) can't read it. It keeps items for 7 days. While sync is on, apps also sync by themselves (nightly and when opened), and the server can see which app, which Kin id and which version is talking. It only counts, anonymously, how many people and Kins use these apps, how often, which app version, and whether a sync failed. Nothing else is collected.</p></div>`;
}
