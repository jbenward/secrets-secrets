// The sync key: made once by whichever app is set up first, then copied into the others. Pure functions,
// used by the screens (to make and show it) and by the run code (to turn it into a lookup token and a cipher key).
const ALPHA = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // 30 letters and digits, no I, L, O, U, 0, 1
export const KEY_CHARS = 25; // about 122 bits

/** A fresh random key, written in groups: ABCDE-FGHJK-MNPQR-STVWX-YZ2345 */
export function makeKey() {
  const bytes = new Uint8Array(KEY_CHARS);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += ALPHA[b % ALPHA.length]; // 256 % 30 leaves a tiny bias, harmless for a key this long
  return group(s);
}

const group = (s) => s.match(/.{1,5}/g).join('-');

/** Accepts a key typed or pasted in any spacing or case. Returns the grouped key, or null when it isn't one. */
export function normalizeKey(text) {
  const s = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length !== KEY_CHARS || [...s].some((c) => !ALPHA.includes(c))) return null;
  return group(s);
}

/** The bytes the cipher and the lookup token are derived from. */
export function keyBytes(key) {
  const s = normalizeKey(key);
  if (!s) throw new Error('not a sync key');
  return new TextEncoder().encode(s.replace(/-/g, ''));
}
