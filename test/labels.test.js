import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCircles, personTag, normalizeCircles } from '../screen/lib/transfer.js';

const at = '2026-01-02T00:00:00Z';
test('a label arriving on a person we already hold is taken, without touching the rest', () => {
  const base = { k1: { kinName: 'A', people: [{ name: 'Dev', relation: 'my brother', blurb: 'mine', updated_at: at, added_at: at }] } };
  const incoming = { k1: { kinName: 'A', people: [{ name: 'dev', relation: 'other', blurb: 'theirs', rel: 'Sibling', feel: 'Close friend', updated_at: at, added_at: at }] } };
  const m = mergeCircles(base, incoming);
  const p = m.circles.k1.people[0];
  assert.equal(m.updated, 1);
  assert.equal(p.rel, 'Sibling'); assert.equal(p.feel, 'Close friend');
  assert.equal(p.relation, 'my brother'); assert.equal(p.blurb, 'mine');
  assert.equal(mergeCircles(m.circles, incoming).updated, 0); // same labels again: nothing changes
  assert.equal(personTag(p), 'Sibling · Close friend');
  assert.equal(personTag({ rel: 'Parent' }), 'Parent');
  assert.equal(personTag({}), '');
  assert.equal(normalizeCircles(m.circles).k1.people[0].rel, 'Sibling');
});
