// The Aliases tab every Kin app shares: one row per alias, one column per Kin, a box where they meet.
// A ticked box means that Kin knows that alias as you. Keep this file identical in every app.
import { liveAliases, newAlias, assignedTo, withKins } from './aliases.js';
import { sortAliases, sortKins } from './chrome.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Which alias is open for editing: an id, 'new', or ''. Kept here so a redraw doesn't close it.
let editing = '';

/** The whole tab. aliases: the app's list; kins: the Kins attached to this app; kinId: the Working Kin (its column is marked). */
export function aliasTabHtml({ aliases, kins, kinId = '' }) {
  const rows = sortAliases(liveAliases(aliases));
  const cols = sortKins(kins);
  const head = cols.map((k) => `<th class="kcol${k.id === kinId ? ' cur' : ''}" scope="col" title="${esc(k.name || k.id)}"><span>${esc(k.name || k.id)}</span></th>`).join('');
  const body = rows.map((a) => {
    const n = cols.filter((k) => assignedTo(a, k.id)).length;
    const summary = !Array.isArray(a.kins) ? 'All Kins' : n === 0 && !a.kins.length ? 'No Kin' : `${n} of ${cols.length}`;
    return `<tr data-aid="${esc(a.id)}"><th class="who" scope="row"><div class="aname"><b>${esc(a.name)}</b></div>
      <div class="small muted">${esc(summary)}</div>
      <div class="arow"><button class="btn ghost" data-at-all>All</button><button class="btn ghost" data-at-none>None</button><button class="btn ghost" data-at-edit>Edit</button></div></th>
      ${cols.map((k) => `<td class="${k.id === kinId ? 'cur' : ''}"><input type="checkbox" data-at-cell="${esc(k.id)}" ${assignedTo(a, k.id) ? 'checked' : ''} aria-label="${esc(a.name)} for ${esc(k.name || k.id)}"></td>`).join('')}</tr>`;
  }).join('');
  const editAlias = editing && editing !== 'new' ? rows.find((a) => a.id === editing) : null;
  const form = editing === 'new' || editAlias ? editForm(editAlias) : '';
  return `<div class="card aliastab"><h2>Who each Kin knows you as</h2>
    <p class="small muted">Tick the Kins that know you by an alias. When a Kin mentions a name, only the aliases ticked for her are considered, so "Ben" means the right Ben. <b>All</b> and <b>None</b> tick or clear a whole row. A Kin you add later knows every alias that is set to All. These choices go with the aliases when you sync, using each Kin's Kindroid id (no names or chats).</p>
    ${rows.length && cols.length ? `<div class="atgrid"><table><thead><tr><th class="who"></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`
      : rows.length ? '<p class="muted small">No Kin is attached to this app yet.</p>' : '<p class="muted small">No aliases yet. Add one below, or bring them in from another Kin app.</p>'}
    ${form || '<div class="row"><button class="btn primary" data-at-new>Add an alias</button></div>'}</div>`;
}

function editForm(a) {
  const v = a || { name: '', fullName: '', aka: '', note: '' };
  return `<div class="item atform" data-at-form><h3>${a ? 'Edit alias' : 'New alias'}</h3>
    <label class="small muted">Name <input type="text" id="atName" maxlength="60" value="${esc(v.name)}" placeholder="e.g. Ben Ward, Young"></label>
    <label class="small muted">Its name in Kindroid (if different) <input type="text" id="atFull" maxlength="80" value="${esc(v.fullName)}" placeholder="e.g. Ben Ward"></label>
    <label class="small muted">Other names she may use <input type="text" id="atAka" maxlength="100" value="${esc(v.aka)}" placeholder="e.g. Ben, Mr. Ward"></label>
    <label class="small muted">Note <input type="text" id="atNote" maxlength="200" value="${esc(v.note)}" placeholder="e.g. her husband, now"></label>
    <div class="row"><button class="btn primary" data-at-save>${a ? 'Save' : 'Add'}</button><button class="btn" data-at-cancel>Cancel</button>${a ? '<button class="btn ghost danger" data-at-del>Delete</button>' : ''}</div>
    ${a ? '' : '<p class="small muted">A new alias starts ticked for every Kin. Press None, then tick the Kins it is for.</p>'}</div>`;
}

/** Handles a click or change inside the tab. ctx: { aliases, kins, save(list), rerender() }. Returns true when it handled the event. */
export async function aliasTabEvent(e, ctx) {
  const t = e.target;
  const row = t.closest && t.closest('[data-aid]');
  const aid = row ? row.dataset.aid : '';
  const now = new Date().toISOString();
  const kinIds = ctx.kins.map((k) => k.id);
  const find = () => ctx.aliases.find((a) => a.id === aid);
  const put = async (next) => { await ctx.save(ctx.aliases.map((a) => (a.id === next.id ? next : a))); ctx.rerender(); };

  if (e.type === 'change' && t.matches && t.matches('[data-at-cell]')) {
    const a = find(); if (!a) return true;
    const on = new Set(kinIds.filter((id) => assignedTo(a, id)));
    if (t.checked) on.add(t.dataset.atCell); else on.delete(t.dataset.atCell);
    await put(withKins(a, [...on], kinIds, now));
    return true;
  }
  if (e.type !== 'click') return false;
  const b = t.closest && t.closest('button');
  if (!b) return false;
  if (b.hasAttribute('data-at-all') || b.hasAttribute('data-at-none')) {
    const a = find(); if (!a) return true;
    const next = { ...a, updatedAt: now };
    if (b.hasAttribute('data-at-all')) delete next.kins; else next.kins = [];
    await put(next);
    return true;
  }
  if (b.hasAttribute('data-at-edit')) { editing = aid; ctx.rerender(); return true; }
  if (b.hasAttribute('data-at-new')) { editing = 'new'; ctx.rerender(); return true; }
  if (b.hasAttribute('data-at-cancel')) { editing = ''; ctx.rerender(); return true; }
  if (b.hasAttribute('data-at-save')) {
    const val = (id) => (document.getElementById(id)?.value || '').trim();
    const name = val('atName');
    if (!name) { ctx.toast && ctx.toast('Give the alias a name first.'); return true; }
    const fields = { name: name.slice(0, 60), fullName: val('atFull').slice(0, 80), aka: val('atAka').slice(0, 100), note: val('atNote').slice(0, 200), updatedAt: now };
    if (editing === 'new') {
      const clash = liveAliases(ctx.aliases).find((a) => a.name.trim().toLowerCase() === name.toLowerCase());
      if (clash) { ctx.toast && ctx.toast(`You already have an alias called ${clash.name}. Edit that one, or give this one a different name.`); return true; }
      await ctx.save([...ctx.aliases, { ...newAlias(name, now), ...fields }]);
    } else {
      const a = ctx.aliases.find((x) => x.id === editing);
      if (!a) { editing = ''; ctx.rerender(); return true; }
      await ctx.save(ctx.aliases.map((x) => (x.id === a.id ? { ...a, ...fields } : x)));
    }
    editing = '';
    ctx.rerender();
    return true;
  }
  if (b.hasAttribute('data-at-del')) {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Press again to delete everywhere'; return true; }
    await ctx.save(ctx.aliases.map((a) => (a.id === editing ? { ...a, deleted: true, updatedAt: now } : a)));
    editing = '';
    ctx.rerender();
    return true;
  }
  return false;
}
