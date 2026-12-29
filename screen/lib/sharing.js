// Whether the sync server is used, set once for all Kins and overridable per Kin. Pure; used by the screen and the run code.
// { sync: 'on' | 'off', kins: { <kinId>: 'on' | 'off' }, extras: boolean }. extras is the opt-in for private extras, off until ticked. A Kin with no entry follows the setting for all Kins.
export const SHARING_FILE = 'sharing.json';
export const defaultSharing = () => ({ sync: 'on', kins: {}, extras: false });

export function normalizeSharing(x) {
  const kins = {};
  for (const [id, v] of Object.entries(x && typeof x.kins === 'object' && x.kins ? x.kins : {})) if (v === 'on' || v === 'off') kins[id] = v;
  return { sync: x?.sync === 'off' ? 'off' : 'on', kins, extras: x?.extras === true };
}

/** Does this Kin share through the sync server? Its own choice if it has one, otherwise the setting for all Kins. */
export const syncOn = (sharing, kinId) => {
  const s = normalizeSharing(sharing);
  return s.kins[kinId] ? s.kins[kinId] === 'on' : s.sync === 'on';
};

/** Has the person ticked the private-extras box? */
export const extrasOn = (sharing) => normalizeSharing(sharing).extras === true;

/** Is the setting for all Kins on? Aliases (your characters) are not per Kin, so they follow this. */
export const globalOn = (sharing) => normalizeSharing(sharing).sync === 'on';

export function sharingCard(sharing, kins, { kinId = null, extras = null } = {}) {
  const s = normalizeSharing(sharing);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const row = (id, name) => {
    const own = s.kins[id] || '';
    return `<label class="row"><span class="grow">${esc(name)}</span><select data-sharekin="${esc(id)}"><option value="">Use the setting for all Kins (${s.sync})</option><option value="on" ${own === 'on' ? 'selected' : ''}>On</option><option value="off" ${own === 'off' ? 'selected' : ''}>Off</option></select></label>`;
  };
  const list = (kinId ? kins.filter((k) => k.id === kinId) : kins);
  return `<div class="card"><h2>Sharing people and characters with other apps</h2>
    <label class="row"><span class="grow">All Kins</span><select id="shareAll"><option value="on" ${s.sync === 'on' ? 'selected' : ''}>On</option><option value="off" ${s.sync === 'off' ? 'selected' : ''}>Off</option></select></label>
    ${list.length ? `<p class="small muted">For one Kin you can override that:</p>${list.map((k) => row(k.id, k.name || k.id)).join('')}` : ''}
    <p class="small muted">On means this app shares through the sync server (needs a sync key, see below). Your characters (aliases) follow the setting for all Kins.</p>
    ${extras ? `<label class="row"><input type="checkbox" id="shareExtras" ${s.extras ? 'checked' : ''}> <span class="grow"><b>${esc(extras.label)}</b></span></label>
    <p class="small muted">${esc(extras.what)}</p><p class="small muted"><b>Benefit:</b> ${esc(extras.benefit)}</p><p class="small muted"><b>Risk:</b> ${esc(extras.risk)}</p><p class="small muted">Unticking stops it at once and the next sync replaces what the server holds; anything left there expires within 7 days.</p>
    ${extras.child ? `<div class="child ${s.extras ? '' : 'off'}"><span class="arrow" aria-hidden="true">↳</span><div><label class="check"><input type="checkbox" id="shareChild" ${extras.child.checked ? 'checked' : ''} ${s.extras ? '' : 'disabled'}> <b>${esc(extras.child.label)}</b></label>
    <p class="small muted">${esc(extras.child.text)}</p></div></div>` : ''}` : ''}</div>`;
}
