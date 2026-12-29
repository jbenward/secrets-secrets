import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runArchiveSync, runArchiveAsync, localIds, archivePath, planArchive } from '../src/gone.js';

const spec = {
  files: (id) => [`kins/${id}/config.json`, `feed/${id}.json`],
  slices: [{ file: 'log.json', mode: 'entries' }, { file: 'state.json', mode: 'kins' }, { file: 'feel.json', mode: 'key' }],
  ids: (mem, names) => names.map((n) => /^kins\/([^/]+)\//.exec(n)?.[1]).filter(Boolean),
};
const seed = () => ({
  'kins/k9/config.json': { a: 1 }, 'feed/k9.json': { f: 1 }, 'kins/k1/config.json': { a: 2 },
  'log.json': [{ id: 'e3', kin_id: 'k1', created: '3' }, { id: 'e2', kin_id: 'k9', created: '2' }, { id: 'e1', kin_id: 'k9', created: '1' }],
  'state.json': { kins: { k1: { n: 1 }, k9: { n: 9 } } }, 'feel.json': { k9: { x: 1 }, k1: { y: 1 } },
});
const mk = (files) => ({ files, k: { readJson: (p, d) => (p in files ? JSON.parse(JSON.stringify(files[p])) : d), writeJson: (p, v) => { files[p] = JSON.parse(JSON.stringify(v)); }, removeFile: (p) => { delete files[p]; }, listNames: () => Object.keys(files) } });

test('archive moves her data out of the main files, restore puts it all back', () => {
  const orig = seed(); const { files, k } = mk(seed());
  const r = runArchiveSync({ k, spec, gone: ['k9'], kinNames: { k9: 'Zed' } });
  assert.deepEqual(r.archived, ['k9']);
  assert.equal(files['kins/k9/config.json'], undefined); assert.equal(files['feed/k9.json'], undefined);
  assert.deepEqual(files['log.json'].map((e) => e.id), ['e3']); assert.deepEqual(Object.keys(files['state.json'].kins), ['k1']); assert.deepEqual(Object.keys(files['feel.json']), ['k1']);
  assert.equal(files[archivePath('k9')].kinName, 'Zed'); assert.equal(files['kins/k1/config.json'].a, 2);
  assert.deepEqual(runArchiveSync({ k, spec, gone: ['k9'] }).archived, []); // nothing more to do
  const back = runArchiveSync({ k, spec, restore: ['k9'] });
  assert.deepEqual(back.restored, ['k9']); assert.equal(files[archivePath('k9')], undefined);
  assert.deepEqual(files['log.json'].map((e) => e.id), ['e3', 'e2', 'e1']);
  assert.deepEqual({ ...files, [archivePath('k9')]: undefined }, { ...orig, [archivePath('k9')]: undefined });
});
test('a run that stopped after writing the archive loses nothing and finishes next time', () => {
  const { files, k } = mk(seed());
  const plan = planArchive({ ...Object.fromEntries(Object.entries(files)) }, spec, 'k9', { names: Object.keys(files) });
  files[archivePath('k9')] = plan.archive; // crashed here: archive written, main files untouched
  runArchiveSync({ k, spec, gone: ['k9'] });
  assert.equal(files['feed/k9.json'], undefined); assert.equal(files[archivePath('k9')].status, 'done');
  assert.equal(files[archivePath('k9')].slices.find((s) => s.file === 'log.json').value.length, 2);
});
test('a half-done removal is finished without dropping what was already moved', () => {
  const { files, k } = mk(seed());
  const plan = planArchive(files, spec, 'k9', { names: Object.keys(files) });
  files[archivePath('k9')] = plan.archive; delete files['feed/k9.json']; files['log.json'] = plan.writes['log.json']; // crashed mid-way
  runArchiveSync({ k, spec, gone: ['k9'] });
  const arc = files[archivePath('k9')];
  assert.ok(arc.files['feed/k9.json']); assert.equal(arc.slices.find((s) => s.file === 'log.json').value.length, 2); assert.equal(arc.status, 'done');
});
test('restore never overwrites newer data, and refuses when a file could not be read', () => {
  const { files, k } = mk(seed());
  runArchiveSync({ k, spec, gone: ['k9'] });
  files['feed/k9.json'] = { newer: true }; files['feel.json'].k9 = { newer: true };
  runArchiveSync({ k, spec, restore: ['k9'] });
  assert.deepEqual(files['feed/k9.json'], { newer: true }); assert.deepEqual(files['feel.json'].k9, { newer: true });
  // unreadable main file: listed but read fails
  const m2 = mk(seed()); runArchiveSync({ k: m2.k, spec, gone: ['k9'] });
  const flaky = { ...m2.k, readJson: (p, d) => (p === 'log.json' ? d : m2.k.readJson(p, d)) };
  const r = runArchiveSync({ k: flaky, spec, restore: ['k9'] });
  assert.equal(r.restored.length, 0); assert.ok(r.problems[0]); assert.ok(m2.files[archivePath('k9')]);
});
test('async driver does the same, and local ids are found', async () => {
  const { files } = mk(seed());
  const store = { read: async (p, d) => (p in files ? JSON.parse(JSON.stringify(files[p])) : d), write: async (p, v) => { files[p] = JSON.parse(JSON.stringify(v)); }, rm: async (p) => { delete files[p]; }, ls: async () => Object.keys(files).map((n) => `10\t${n}`).join('\n') };
  assert.deepEqual((await runArchiveAsync({ store, spec, gone: ['k9'] })).archived, ['k9']);
  assert.deepEqual((await runArchiveAsync({ store, spec, restore: ['k9'] })).restored, ['k9']);
  assert.deepEqual(files['log.json'].map((e) => e.id), ['e3', 'e2', 'e1']);
  assert.deepEqual(localIds(spec, seed(), Object.keys(seed())).sort(), ['k1', 'k9']);
});
