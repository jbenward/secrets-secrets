import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClueSeeds } from '../src/clues.js';

const own = (id, status, answer, extra = {}) => ({ id, kind: 'own', status, answer, ...extra });

test('clue seeds: only secrets typed by hand that are not out in the open, first 100 characters', () => {
  const long = 'x'.repeat(300);
  const data = { items: [
    own('a', 'undiscovered', 'I kept a hotel receipt from the weekend with Dev'),
    own('b', 'hidden', long),
    own('c', 'revealed', 'already told'),
    own('d', 'hidden', 'her confession', { category: 'confession' }),
    { id: 'e', kind: undefined, status: 'hidden', answer: 'asked of her, not typed' },
    own('f', 'planted', '   '),
  ] };
  const s = buildClueSeeds('k', data, 0);
  assert.equal(s.seeds.length, 2);
  assert.match(s.seeds[0].gist, /hotel receipt/);
  assert.ok(s.seeds[1].gist.length < 200);
  assert.ok(!s.seeds[1].gist.includes('x'.repeat(101)));
  assert.equal(buildClueSeeds('k', { items: [] }).seeds.length, 0);
  assert.equal(buildClueSeeds('k', null).seeds.length, 0);
});
