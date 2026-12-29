import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findGone, settle, dropGone, GRACE_MS } from '../src/gone.js';

const day = GRACE_MS;
const mem = (init = {}) => { const f = { ...init }; return { files: f, readJson: (p, d) => (p in f ? JSON.parse(JSON.stringify(f[p])) : d), writeJson: (p, v) => { f[p] = JSON.parse(JSON.stringify(v)); } }; };
const item = (id, kins, circles = {}) => ({ id, value: { kins, circles } });

test('a Kin listed by another app is never gone', () => {
  const r = findGone({ minOthers: 1, app: 'a', own: ['k1'], items: [item('b', ['k1', 'k2'])], ids: ['k1', 'k2'], now: 1e12 });
  assert.deepEqual(r.gone, []); assert.deepEqual(r.seen, {});
});
test('an empty own list (failed load) clears nothing', () => {
  assert.deepEqual(findGone({ minOthers: 1, app: 'a', own: [], items: [], ids: ['k9'], now: 1 }).gone, []);
});
test('an app that sent no Kin list means we cannot tell', () => {
  assert.deepEqual(findGone({ minOthers: 1, app: 'a', own: ['k1'], items: [{ id: 'b', value: { circles: {} } }], ids: ['k9'], seen: { k9: new Date(1e11).toISOString() }, now: 1e11 + 10 * day }).gone, []);
});
test('unlisted everywhere: first seen, then gone after a day', () => {
  const t0 = 1e12;
  const a = findGone({ minOthers: 1, app: 'a', own: ['k1'], items: [item('b', ['k1'])], ids: ['k1', 'k9'], now: t0 });
  assert.deepEqual(a.gone, []); assert.ok(a.seen.k9);
  const b = findGone({ minOthers: 1, app: 'a', own: ['k1'], items: [item('b', ['k1'])], ids: ['k9'], seen: a.seen, now: t0 + day + 1 });
  assert.deepEqual(b.gone, ['k9']);
});
test('settle moves her people to forgotten, tells once, and offers her back', () => {
  const k = mem({ 'sync/gone-seen.json': { k9: new Date(1e11).toISOString() } });
  const items = [item('b', ['k1'], { k9: { kinName: 'Zed', people: [{ name: 'P' }] } })];
  const r = settle({ minOthers: 1, k, app: 'a', own: ['k1'], items, circles: { k1: { people: [] }, k9: { kinName: 'Zed', people: [{ name: 'P' }] } }, now: 1e11 + 5 * day });
  assert.deepEqual(r.gone, ['k9']); assert.equal(r.circles.k9, undefined);
  assert.equal(k.files['sync/forgotten.json'].k9.circle.kinName, 'Zed');
  assert.deepEqual(k.files['sync/cleared.json'].pending.map((p) => p.name), ['Zed']);
  assert.equal(dropGone({ items: [{ circles: { k9: {}, k1: {} }, secrets: [{ kin: 'k9' }] }] }, r.gone).items[0].secrets.length, 0);
  k.files['sync/cleared.json'] = { pending: [], done: ['k9'] };
  const again = settle({ minOthers: 1, k, app: 'a', own: ['k1'], items, circles: r.circles, now: 1e11 + 6 * day });
  assert.equal(k.files['sync/cleared.json'].pending.length, 0);
  assert.deepEqual(again.gone, ['k9']); // still filtered while another app lists her circle, but never told twice
  // she is attached again: nothing comes back by itself, she is offered
  const offer = settle({ minOthers: 1, k, app: 'a', own: ['k1', 'k9'], items: [item('b', ['k1', 'k9'])], circles: r.circles, now: 1e11 + 7 * day });
  assert.equal(offer.circles.k9, undefined); assert.equal(offer.offers[0].name, 'Zed'); assert.equal(k.files['sync/restore-offer.json'].offers.length, 1);
  k.files['sync/restore-answers.json'] = { k9: 'yes' };
  const back = settle({ minOthers: 1, k, app: 'a', own: ['k1', 'k9'], items: [item('b', ['k1', 'k9'])], circles: r.circles, now: 1e11 + 8 * day });
  assert.equal(back.circles.k9.kinName, 'Zed'); assert.equal(back.backCount, 1); assert.equal(k.files['sync/forgotten.json'].k9, undefined); assert.equal(k.files['sync/restore-offer.json'].offers.length, 0);
});

test('answering no leaves her out and stops the offer', () => {
  const k = mem({ 'sync/forgotten.json': { k9: { at: 'x', circle: { kinName: 'Zed', people: [] } } }, 'sync/restore-answers.json': { k9: 'no' } });
  const r = settle({ minOthers: 1, k, app: 'a', own: ['k1', 'k9'], items: [item('b', ['k1', 'k9'])], circles: {}, now: 1e12 });
  assert.equal(r.circles.k9, undefined); assert.equal(r.offers.length, 0); assert.equal(k.files['sync/forgotten.json'].k9.declined, true);
  assert.equal(settle({ minOthers: 1, k, app: 'a', own: ['k1', 'k9'], items: [item('b', ['k1', 'k9'])], circles: {}, now: 1e12 + 1 }).offers.length, 0);
});
test('fewer than four other apps sharing means we cannot tell', () => {
  const r = findGone({ app: 'a', own: ['k1'], items: [item('b', ['k1'])], ids: ['k9'], seen: { k9: new Date(1e11).toISOString() }, now: 1e11 + 9 * day });
  assert.deepEqual(r.gone, []);
});
