// Short descriptions of secrets the user typed himself, for Random Events' optional clue suggestions.
// Only the first words of each go out (never the whole text), and only with "Also sync private story details" and
// the "Let Random Events make clues" box both ticked. Pure: main.js does the reading and sending.
export const CLUE_SETTINGS_FILE = 'clue-settings.json';
const OPEN = new Set(['undiscovered', 'planted', 'teased', 'hidden']); // not yet out in the open with the Kin

export function buildClueSeeds(kinId, data, now = Date.now()) {
  const items = (Array.isArray(data?.items) ? data.items : [])
    .filter((it) => it && it.kind === 'own' && OPEN.has(it.status) && String(it.answer || '').trim() && it.category !== 'confession')
    .slice(0, 5);
  return {
    v: 1,
    kinId,
    updatedAt: new Date(now).toISOString(),
    seeds: items.map((it) => ({ id: String(it.id).slice(0, 40), gist: `a secret she is keeping, in your words: "${String(it.answer).replace(/\s+/g, ' ').trim().slice(0, 100)}"` })),
  };
}
