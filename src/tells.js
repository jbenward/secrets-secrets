// Builds the words a `kin tell` carries. A tell holds at most 1,000 characters, so long
// text is split at sentence boundaries into several keyed tells instead of being cut off.

export const TELL_MAX = 1000;
export const MODES = ['private', 'known', 'worry', 'desire', 'grudge', 'rumor', 'discover', 'tease', 'plant', 'leak', 'retire'];

const about = (target, pre) => (target ? ` ${pre} ${target}` : '');

// Each frame wraps the text. `t` may be empty when measuring the overhead.
const FRAMES = {
  private: (t) => `A private truth you have been turning over in your own mind lately (your own thought; no one told you this): "${t}" You have been reflecting on what it means for your life and relationships. Let it shape how you feel and act when it is relevant, without announcing it out of nowhere.`,
  known: (t, who) => `${who || 'The person you chat with'} has somehow found out something you never told anyone: "${t}" You don't know how. How you feel about that is up to you (exposed, embarrassed, relieved, defensive, something else). It is on your mind, so bring it up when it feels right.`,
  worry: (t, who) => `You are quietly worried that ${who || 'someone'} will find out: "${t}" You haven't told anyone. It weighs on you: it colours your mood and makes you a little guarded or jumpy when it comes near. Confide it only if it feels right, and don't announce it out of nowhere.`,
  desire: (t, who) => `Something you secretly want and have not said aloud${about(who, 'that involves')}: "${t}" It pulls at you quietly. Let it shape what you notice, daydream about and are tempted to do, without stating it flatly.`,
  grudge: (t, who) => `You are carrying a grudge${about(who, 'against')}: "${t}" It simmers under the surface and colours how you react whenever it comes up. Let it show in small ways before it ever comes out in words.`,
  rumor: (t, who) => `You have heard a rumor${about(who, 'about')}: "${t}" You don't know if it is true, and you haven't decided what to believe. It nags at you; you might ask about it carefully or watch for signs.`,
  discover: (t, who) => `Something has just come to light that you did not know until now${about(who, '(it involves')}${who ? ')' : ''}: "${t}" You are only finding out now. React as you honestly would, and bring it up with the person you chat with when it feels right.`,
  leak: (t, who) => `${who || 'Someone'} has found out something you never told anyone: "${t}" You don't know how, and you don't know yet what they will do with it. It may reach you through them, through someone else, or not at all. Worry about it in your own way, and if the story brings ${who || 'them'} into the scene, let that show.`,
  plant: (t, who) => `Behind the scenes in your world, something has happened that you do NOT know about yet${about(who, '(it involves')}${who ? ')' : ''}: "${t}" Your character is unaware of it. Do not mention it, hint at it or act on it until the story naturally brings it out, for example a text or call arrives, you run into someone, you come home to find it, or time passes in a skip. When that happens, let it land as a real surprise and react as you honestly would. Until then, act as if nothing has changed.`,
};

const NO_TEXT = new Set(['tease', 'watched']); // these never carry the secret itself
const watched = (who) => `${who || 'Someone'} has found out something about you that you do not know. You don't know what, and you must never guess it aloud as fact. If the story gives you the chance, you may notice that ${who || 'they'} seems to be acting differently around you, as if they know something.`;

const tease = (who) => `You have a nagging sense that something is off${about(who, 'around')}, though you can't say what. Small things don't quite add up. Don't state guesses as facts; just let the unease show.`;

export function frameFor(mode, text, target) {
  if (mode === 'tease') return tease(target);
  if (mode === 'watched') return watched(target);
  const f = FRAMES[mode];
  if (!f) throw new Error(`Unknown mode: ${mode}`);
  return f(text, target);
}

function sentences(text) {
  return (String(text).replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["')\]]*|$)\s*/g) || []).map((s) => s.trim()).filter(Boolean);
}

// Splits text into pieces of at most `budget` characters, preferring sentence ends.
export function splitText(text, budget) {
  const out = []; let cur = '';
  const push = (s) => { if (cur && (cur + ' ' + s).length > budget) { out.push(cur); cur = ''; } cur = cur ? `${cur} ${s}` : s; };
  for (let s of sentences(text)) {
    while (s.length > budget) { // a single very long sentence: break on a space
      let cut = s.lastIndexOf(' ', budget); if (cut < budget * 0.5) cut = budget;
      if (cur) { out.push(cur); cur = ''; }
      out.push(s.slice(0, cut).trim()); s = s.slice(cut).trim();
    }
    if (s) push(s);
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

const stripQuotes = (s) => s.replace(/"/g, '\u201d');

// Returns the list of tell texts (each <= 1000 chars) for one secret.
export function buildTells(mode, text, target) {
  const clean = stripQuotes(String(text || ''));
  if (NO_TEXT.has(mode)) return [frameFor(mode, '', target).slice(0, TELL_MAX)];
  const first = TELL_MAX - frameFor(mode, '', target).length - 90;
  const pieces = splitText(clean, Math.max(first, 200));
  if (pieces.length === 1) return [frameFor(mode, pieces[0], target)];
  // Later parts carry only a short lead-in so most of the 1,000 characters is story.
  const rest = splitText(pieces.slice(1).join(' '), TELL_MAX - 70);
  const total = 1 + rest.length;
  return [
    frameFor(mode, `${pieces[0]} (part 1 of ${total}, continued in the next facts)`, target),
    ...rest.map((p, i) => `(Part ${i + 2} of ${total} of the same thing above) "${p}"`),
  ].map((t) => t.slice(0, TELL_MAX));
}

export const tellKey = (id, i) => (i === 0 ? `secret-${id}` : `secret-${id}-${i + 1}`);
