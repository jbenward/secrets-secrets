import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPayload, buildInbox, replacedBy } from '../src/hub.js';
import { syncOn, normalizeSharing } from '../screen/lib/sharing.js';
import { newAlias } from '../screen/lib/aliases.js';

const person = (name, at) => ({ name, relation: 'friend', updated_at: at, added_at: at });
const circles = { k1: { kinName: 'Ava', people: [person('Dev', '2026-01-02T00:00:00Z')] }, k2: { kinName: 'Bea', people: [person('Sam', '2026-01-02T00:00:00Z')] } };

test('sharing: all Kins on, one Kin off; all Kins off, one Kin on', () => {
  assert.equal(syncOn({ sync: 'on', kins: { k2: 'off' } }, 'k1'), true);
  assert.equal(syncOn({ sync: 'on', kins: { k2: 'off' } }, 'k2'), false);
  assert.equal(syncOn({ sync: 'off', kins: { k2: 'on' } }, 'k2'), true);
  assert.equal(syncOn({ sync: 'off', kins: { k2: 'on' } }, 'k1'), false);
  assert.equal(syncOn(null, 'k1'), true);
  assert.deepEqual(normalizeSharing({ sync: 'x', kins: { a: 'maybe', b: 'off' } }), { sync: 'on', kins: { b: 'off' }, extras: false });
});

test('payload leaves out Kins that do not share, and aliases when all-Kins is off', () => {
  const a = newAlias('Ben');
  const p = buildPayload({ app: 'secrets-secrets', aliases: [a], circles, secrets: [{ text: 'x', kin: 'k2' }, { text: 'y', kin: 'k1' }], sharing: { sync: 'on', kins: { k2: 'off' } } });
  assert.deepEqual(Object.keys(p.circles), ['k1']);
  assert.equal(p.secrets.length, 1);
  assert.equal(p.aliases.length, 1);
  const q = buildPayload({ app: 'x', aliases: [a], circles, sharing: { sync: 'off', kins: { k1: 'on' } } });
  assert.deepEqual(Object.keys(q.circles), ['k1']);
  assert.equal(q.aliases.length, 0);
});

test('inbox skips this app, other formats, and Kins that do not share', () => {
  const mine = buildPayload({ app: 'other-life', circles, sharing: null });
  const items = [{ id: 'other-life', value: mine }, { id: 'random-events', value: { ...mine, from: 'random-events' } }, { id: 'junk', value: { format: 'nope' } }];
  const inbox = buildInbox({ app: 'other-life', items, sharing: { sync: 'on', kins: { k1: 'off' } } });
  assert.equal(inbox.items.length, 1);
  assert.deepEqual(Object.keys(inbox.items[0].circles), ['k2']);
});

test('replacedBy lists the people an incoming newer edit would replace, and not older ones', () => {
  const newer = { k1: { people: [person('dev', '2026-02-01T00:00:00Z')] }, k2: { people: [person('Sam', '2025-01-01T00:00:00Z')] } };
  const r = replacedBy(circles, newer);
  assert.equal(r.length, 1);
  assert.equal(r[0].was.name, 'Dev');
});

test('feeling labels leave and enter only with the private-details box (never in Other Life)', () => {
  const withFeel = { k1: { kinName: 'Ava', people: [{ name: 'Dev', rel: 'Parent', feel: 'Wary', updated_at: '2026-01-02T00:00:00Z', added_at: '2026-01-02T00:00:00Z' }] } };
  const sent = (sharing) => buildPayload({ app: 'x', circles: withFeel, sharing }).circles.k1.people[0];
  assert.equal(sent({ sync: 'on', kins: {} }).rel, 'Parent');
  assert.equal(sent({ sync: 'on', kins: {} }).feel, '');
  const withBox = sent({ sync: 'on', kins: {}, extras: true }).feel;
  assert.equal(withBox, /other-life/.test(import.meta.url) ? '' : 'Wary'); // box on: the feeling goes (Other Life has no box: never)
  const inbox = buildInbox({ items: [{ id: 'intimacy-tracker', value: { format: 'kin-apps-transfer', version: 1, at: 'x', circles: withFeel } }], sharing: { sync: 'on', kins: {} } });
  assert.equal(inbox.items[0].circles.k1.people[0].feel, '');
  assert.equal(inbox.items[0].circles.k1.people[0].rel, 'Parent');
});
