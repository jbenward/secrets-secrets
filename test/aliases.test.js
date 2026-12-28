import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../screen/lib/aliases.js';
import { aliasTabHtml } from '../screen/lib/aliastab.js';

const al = (id, name, extra = {}) => ({ id, name, fullName: '', aka: '', note: '', updatedAt: '2026-01-01T00:00:00.000Z', ...extra });
const KINS = [{ id: 'k1', name: 'Abella' }, { id: 'k2', name: 'Odie' }, { id: 'k3', name: 'Zed' }];
const ids = KINS.map((k) => k.id);

test('an alias with no kins list is for every Kin (today\'s behaviour)', () => {
  const list = [al('a', 'Ben')];
  assert.equal(A.aliasesForKin(list, 'k1').length, 1);
  assert.equal(A.aliasesForKin(list, 'brand-new-kin').length, 1);
});
test('only assigned Kins know an assigned alias; none means no Kin; no kinId means all', () => {
  const list = [al('a', 'Ben Ward, Now', { kins: ['k1'] }), al('b', 'Ben Ward, Young', { kins: [] }), al('c', 'Ben')];
  assert.deepEqual(A.aliasesForKin(list, 'k1').map((a) => a.id), ['a', 'c']);
  assert.deepEqual(A.aliasesForKin(list, 'k2').map((a) => a.id), ['c']);
  assert.equal(A.aliasesForKin(list).length, 3);
});
test('deleted aliases are never offered', () => {
  assert.equal(A.aliasesForKin([al('a', 'Ben', { deleted: true })], 'k1').length, 0);
});
test('the kins list survives normalising, merging and the transfer file', () => {
  const a = al('a', 'Ben', { kins: ['k1', 'k1', 'k2'] });
  assert.deepEqual(A.normalizeAlias(a).kins, ['k1', 'k2']);
  assert.equal('kins' in A.normalizeAlias(al('b', 'Ann')), false);
  const newer = { ...a, kins: ['k3'], updatedAt: '2026-02-01T00:00:00.000Z' };
  assert.deepEqual(A.mergeAliases([a], [newer]).aliases[0].kins, ['k3']);
  assert.deepEqual(A.readAliasFile(A.aliasFile([a]))[0].kins, ['k1', 'k2']);
});
test('withKins: unticking one box makes a list, ticking them all goes back to every Kin', () => {
  const base = al('a', 'Ben');
  const some = A.withKins(base, ['k1', 'k3'], ids);
  assert.deepEqual(some.kins, ['k1', 'k3']);
  assert.ok(Date.parse(some.updatedAt) > Date.parse(base.updatedAt));
  const all = A.withKins(some, ids, ids);
  assert.equal('kins' in all, false);
});
test('withKins keeps Kins this app cannot see', () => {
  const a = al('a', 'Ben', { kins: ['k1', 'hidden'] });
  assert.deepEqual(A.withKins(a, ['k1', 'k2'], ids).kins.sort(), ['hidden', 'k1', 'k2']);
});
test('the alias a Kin is told you are chatting as: the pick if she knows it, else her first A to Z', () => {
  const list = [al('b', 'Ben Young', { kins: ['k2'] }), al('a', 'Ben Now', { kins: ['k1'] }), al('c', 'Zed Me', { kins: ['k1'] })];
  assert.equal(A.activeAliasFor(list, 'k1', 'c'), 'c');
  assert.equal(A.activeAliasFor(list, 'k1', 'b'), 'a');
  assert.equal(A.activeAliasFor(list, 'k3', 'b'), '');
});
test('the grid has a row per alias, a column per Kin and ticks only assigned boxes', () => {
  const html = aliasTabHtml({ aliases: [al('a', 'Ben Now', { kins: ['k1'] }), al('b', 'Ben')], kins: KINS, kinId: 'k1' });
  assert.equal((html.match(/data-at-cell="/g) || []).length, 6);
  assert.equal((html.match(/data-at-cell="[^"]*" checked/g) || []).length, 4); // 1 for Ben Now, 3 for Ben
  assert.ok(html.includes('data-at-all') && html.includes('data-at-none'));
  assert.ok(html.includes('1 of 3') && html.includes('All Kins'));
});
