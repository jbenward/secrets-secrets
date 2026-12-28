// People a Kin keeps private from the user, shared between Intimacy Tracker (where she names them), Relationships and
// Secrets, Secrets. Only travels with both "Also sync private story details" and Intimacy Tracker's own box ticked.
// The name stays covered everywhere until the user does Look (she knows) or Snoop (50/50 she notices) in ANY of the apps:
// that choice is shared, so she is told once and the person is uncovered everywhere. Pure functions; keep identical in
// every app that has this file. No platform calls here.
export const HIDDEN_KIND = 'it-hidden'; // Intimacy Tracker's list for one Kin (id = Kin id)
export const LOOK_KIND = 'hidden-look'; // one item per app and Kin: the Looks and Snoops done in that app
export const HIDDEN_FILE = 'hidden-people.json'; // what this app holds locally, by Kin

const low = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
const clip = (v, n) => String(v ?? '').slice(0, n);
/** An opaque id for a hidden person, so a Look can be shared without sending the name a second time. */
export function hiddenId(name) {
  let h = 5381;
  for (const ch of low(name)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `h-${h.toString(36)}`;
}
export const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');

/** Intimacy Tracker: its hidden rows as the list other apps read. rows is feelings.json for one Kin. */
export function publicList(rows) {
  return Object.values(rows || {}).filter((r) => r.hidden && low(r.label)).slice(0, 5).map((r) => ({
    id: hiddenId(r.label), name: clip(r.label, 80), rel: clip(r.relationLabel, 40), feel: clip(r.feelingLabel, 40),
    revealed: r.revealed === 'look' || r.revealed === 'snoop' ? r.revealed : '', caught: r.caught === true,
  }));
}

const cleanPerson = (p) => (p && low(p.name) ? {
  id: clip(p.id || hiddenId(p.name), 40), name: clip(p.name, 80), rel: clip(p.rel, 40), feel: clip(p.feel, 40),
  revealed: p.revealed === 'look' || p.revealed === 'snoop' ? p.revealed : '', caught: p.caught === true,
} : null);

/** Folds Intimacy Tracker's list and every app's Looks into what this app shows. Anything uncovered anywhere stays uncovered. */
export function mergeState(itValue, lookValues, now = new Date().toISOString()) {
  const people = (Array.isArray(itValue?.people) ? itValue.people : []).map(cleanPerson).filter(Boolean).slice(0, 5);
  const looks = [];
  for (const v of lookValues || []) for (const l of Array.isArray(v?.looks) ? v.looks : []) looks.push(l);
  for (const l of looks) {
    const p = people.find((x) => x.id === l?.id);
    if (!p || p.revealed) continue;
    p.revealed = l.mode === 'look' ? 'look' : 'snoop';
    p.caught = l.mode === 'look' ? true : l.caught === true;
  }
  return { people, updatedAt: now };
}

/** Whether she notices: Look is open (she knows). Snoop is 50/50. */
export const wasCaught = (mode, roll = Math.random()) => (mode === 'look' ? true : roll < 0.5);

/** The user looks at or snoops on one hidden person. Returns the new state, the Look to publish, and what to tell her ('' = nothing). */
export function uncoverPerson(state, id, mode, roll = Math.random(), now = new Date().toISOString()) {
  const p = state?.people?.find((x) => x.id === id);
  if (!p || p.revealed) return null;
  const caught = wasCaught(mode, roll);
  const m = mode === 'look' ? 'look' : 'snoop';
  const tell = m === 'look'
    ? `The user asked to see who you keep private and looked at it openly: they now know about ${p.name}. They did not hide it from you. React as you would, in your own character.`
    : caught ? `You noticed the user snooping around to find out about ${p.name}, someone you keep private. Now they know. React as you would, in your own character.` : '';
  const people = state.people.map((x) => (x.id === id ? { ...x, revealed: m, caught } : x));
  return { state: { ...state, people, updatedAt: now }, look: { id, mode: m, caught, at: now }, tell };
}

/** Looks this app has done, kept so they are published again each sync. */
export const addLook = (looks, look) => [...(Array.isArray(looks) ? looks.filter((l) => l.id !== look.id) : []), look].slice(-20);

/** Names still covered, so text can be masked. */
export const sealedNames = (state) => (state?.people || []).filter((p) => !p.revealed).map((p) => low(p.name));
export function maskSealed(text, state) {
  let t = String(text ?? '');
  const names = sealedNames(state).flatMap((n) => [n, n.split(' ')[0]]).filter((n, i, a) => n.length > 2 && a.indexOf(n) === i).sort((a, b) => b.length - a.length);
  for (const n of names) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), 'someone private');
  return t;
}

/** Hidden people who are also named in a covered hidden storyline read as that one secret, so they get no card of their own. */
export function cardsToShow(state, storylinePeople = []) {
  const inStory = new Set(storylinePeople.map(low));
  return (state?.people || []).filter((p) => p.revealed || !(inStory.has(low(p.name)) || [...inStory].some((n) => n && low(p.name).split(' ')[0] === n.split(' ')[0] && n.length > 2)));
}

/** One line for a person who has been uncovered. */
export const revealedLine = (p) => `${p.name}${[p.rel, p.feel].filter(Boolean).length ? ` (${[p.rel, p.feel].filter(Boolean).join(' · ')})` : ''} · ${p.revealed === 'look' ? 'you looked' : p.caught ? 'you snooped and she noticed' : 'you snooped and she did not notice'}`;
