import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from '../screen/lib/hiddenpeople.js';

const here = dirname(fileURLToPath(import.meta.url));
function setup(extras) {
  const root = mkdtempSync(join(tmpdir(), 'kin-hid-'));
  mkdirSync(join(root, 'files'), { recursive: true });
  writeFileSync(join(root, 'calls.log'), '');
  writeFileSync(join(root, 'files/sharing.json'), JSON.stringify({ sync: 'on', kins: {}, extras }));
  writeFileSync(join(root, 'files/hidden-people.json'), JSON.stringify({ kins: { kin_ava: { people: [{ id: H.hiddenId('Dev'), name: 'Dev', rel: 'Colleague', feel: 'Crush', revealed: '', caught: false }] } } }));
  return root;
}
const run = (root, input) => {
  execFileSync('node', [join(here, '..', 'main.js')], { input: JSON.stringify({ trigger: 'action', action: 'reveal_hidden', input }), env: { ...process.env, FAKE_ROOT: root, KIN_BIN: join(here, 'fake-kin.mjs') } });
  return readFileSync(join(root, 'calls.log'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
};

test('Look tells her once and uncovers the person; box off does nothing', () => {
  const off = setup(false);
  assert.ok(!run(off, { kin_id: 'kin_ava', id: H.hiddenId('Dev'), mode: 'look' }).some((c) => c[0] === 'tell'));
  const on = setup(true);
  const calls = run(on, { kin_id: 'kin_ava', id: H.hiddenId('Dev'), mode: 'look' });
  assert.ok(calls.some((c) => c[0] === 'tell' && /Dev/.test(c[1])));
  assert.equal(JSON.parse(readFileSync(join(on, 'files/hidden-people.json'), 'utf8')).kins.kin_ava.people[0].revealed, 'look');
  const again = run(on, { kin_id: 'kin_ava', id: H.hiddenId('Dev'), mode: 'look' });
  assert.equal(again.filter((c) => c[0] === 'tell').length, 1);
});

test('someone in a covered hidden storyline gets no card of their own; a Look elsewhere uncovers here', () => {
  const st = { people: [{ id: 'h-1', name: 'Dev Patel', revealed: '' }, { id: 'h-2', name: 'Sam', revealed: '' }] };
  assert.deepEqual(H.cardsToShow(st, ['dev']).map((p) => p.name), ['Sam']);
  const merged = H.mergeState({ people: [{ id: H.hiddenId('Sam'), name: 'Sam' }] }, [{ looks: [{ id: H.hiddenId('Sam'), mode: 'look' }] }]);
  assert.equal(merged.people[0].revealed, 'look');
});
