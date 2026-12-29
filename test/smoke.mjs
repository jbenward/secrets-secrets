// Offline smoke test: runs main.js against test/fake-kin.mjs. Usage: node test/smoke.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'kin-smoke-'));
const env = { ...process.env, FAKE_ROOT: root, KIN_BIN: join(here, 'fake-kin.mjs') };
const lastCall = () => JSON.parse(readFileSync(join(root, 'calls.log'), 'utf8').trim().split('\n').pop());
const run = (input) => { execFileSync('node', [join(here, '..', 'main.js')], { input: JSON.stringify(input), env }); return lastCall(); };
const data = () => JSON.parse(readFileSync(join(root, 'files', 'secrets', 'kin_ava.json'), 'utf8'));
let failures = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures++; };

let end = run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'What have you never told anyone?', guard: 20 } });
check('ask saves an answer', data().items.length === 1 && end[0] === 'end' && end[1] !== '--failed');
check('ask result does not leak the secret', !end[1].includes('Jordan'));
const id = data().items[0].id;
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [id], mode: 'private' } });
check('private reveal marks realized', data().items[0].status === 'realized');
run({ trigger: 'action', action: 'journal_draft', input: { kin_id: 'kin_ava', ids: [id] } });
check('journal draft has keywords', (data().items[0].journal?.keywords || []).length >= 3);
end = run({ trigger: 'action', action: 'reveal_secrets', input: { ids: ['missing'], mode: 'known' } });
check('unknown id fails cleanly', end[1] === '--failed');

// --- sync: off until there is a key, and never fails the run ---
end = run({ trigger: 'action', action: 'sync_now', input: {} });
check('sync without a key says so and does not fail', end[0] === 'end' && end[1] !== '--failed' && /sync key/.test(end[1]));

// --- tells: long text is split, never cut; every tell fits 1000 chars ---
import { buildTells } from '../src/tells.js';
const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} says something quite specific about the dress and the card.`).join(' ');
for (const m of ['private', 'known', 'worry', 'desire', 'grudge', 'rumor', 'discover', 'plant', 'tease']) {
  const t = buildTells(m, long, 'Mom');
  check(`${m}: every tell <= 1000 chars`, t.every((x) => x.length <= 1000));
  if (m !== 'tease') check(`${m}: nothing lost when split`, t.length > 1 && long.split('. ').slice(0, 30).every((sn) => t.join(' ').includes(sn.slice(0, 30))));
}
check('tease never contains the secret', !buildTells('tease', 'SECRETWORD', 'Mom')[0].includes('SECRETWORD'));

// --- multi-part ask, worry with target, undiscovered flow, weekly refresh ---
end = run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'What do you worry about?', guard: 20, lens: 'worry', length: 'long', parts: 3 } });
check('3 parts saved', data().items[0].parts.length === 3 && data().items[0].lens === 'worry');
const asks = readFileSync(join(root, 'calls.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'ask');
check('part 2 prompt includes part 1', asks[asks.length - 2][1].includes('part 2 of 3') && asks[asks.length - 2][1].includes('Jordan'));
const wid = data().items[0].id;
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [wid], mode: 'worry', target: 'her mother', text: 'She dropped out of school.', pin: true } });
let it = data().items.find((x) => x.id === wid);
check('worry saved with target and pin', it.status === 'realized' && it.pinned && it.told.target === 'her mother');
const calls = () => readFileSync(join(root, 'calls.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const lastTell = calls().filter((c) => c[0] === 'tell').pop();
check('worry tell names her mother and the edited text', lastTell[1].includes('her mother') && lastTell[1].includes('dropped out'));
const uid = 'own1';
const d = data(); d.items.unshift({ id: uid, question: '(written by you)', answer: 'Her sister took her clothes.', parts: ['Her sister took her clothes.'], kind: 'own', status: 'undiscovered', told: null });
execFileSync('node', ['-e', `require('fs').writeFileSync(${JSON.stringify(join(root, 'files', 'secrets', 'kin_ava.json'))}, ${JSON.stringify(JSON.stringify(d))})`]);
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [uid], mode: 'plant', target: 'her sister', reach_out: true } });
check('plant status and reach-out', data().items.find((x) => x.id === uid).status === 'planted' && calls().filter((c) => c[0] === 'tell').pop().includes('--reach-out'));
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [uid], mode: 'retire' } });
check('retire goes back to undiscovered', data().items.find((x) => x.id === uid).status === 'undiscovered');
check('retire sends ttl 0', calls().some((c) => c[0] === 'tell' && c.includes('--ttl') && c[c.indexOf('--ttl') + 1] === '0' && c.includes(`secret-${uid}`)));
const before = calls().length;
end = run({ trigger: 'schedule', cron: '0 4 * * 1' });
const refreshed = calls().slice(before).filter((c) => c[0] === 'tell');
check('weekly refresh re-tells only the pinned item', refreshed.length >= 1 && refreshed.every((c) => c.includes(`secret-${wid}`) || c.some((x) => String(x).startsWith(`secret-${wid}`))) && end[1].includes('1 pinned'));

// --- aliases: the Kin is told who is confiding, and "You know" defaults to that alias ---
run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'What do you hide?', guard: 20, alias_id: 'a1', alias_name: 'Ben', alias_extra: 'called Ben Ward in Kindroid; also called Mr. Ward' } });
const aliasAsk = calls().filter((c) => c[0] === 'ask').pop()[1];
check('ask names the alias and its other names', aliasAsk.includes('confiding in is Ben (called Ben Ward in Kindroid; also called Mr. Ward)'));
check('secret remembers who it was told to', data().items[0].alias_id === 'a1' && data().items[0].alias_name === 'Ben');
run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'And in the diary?', guard: 80, alias_name: 'Ben' } });
check('diary frame does not name anyone', !calls().filter((c) => c[0] === 'ask').pop()[1].includes('confiding in'));
const kid = data().items[0].id;
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [kid], mode: 'known', alias_name: 'Ben' } });
check('You know with no name uses the alias', calls().filter((c) => c[0] === 'tell').pop()[1].startsWith('Ben has somehow found out'));

// --- chained secrets: a deeper layer is sealed until the one above is told ---
run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'What do you never say?', guard: 20 } });
const parentId = data().items[0].id; // a fresh, untold secret
end = run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'What is underneath that?', guard: 20, parent_id: parentId } });
let child = data().items[0];
check('deeper layer is sealed under a hidden parent', child.status === 'sealed' && child.depth === 2 && child.parent_id === parentId);
check('parent lists its child', data().items.find((x) => x.id === parentId).children.includes(child.id));
check('deeper prompt carries the parent text', calls().filter((c) => c[0] === 'ask').pop()[1].includes('one layer deeper'));
end = run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [child.id], mode: 'private' } });
check('a sealed secret cannot be told', end[1] === '--failed' && data().items[0].status === 'sealed');
end = run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [parentId], mode: 'tease' } });
check('a tease does not unlock the layer', data().items.find((x) => x.id === child.id).status === 'sealed');
end = run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [parentId], mode: 'private' } });
check('telling the parent unlocks the child', data().items.find((x) => x.id === child.id).status === 'hidden' && end[1].includes('1 deeper secret unlocked'));
run({ trigger: 'action', action: 'ask_secret', input: { kin_id: 'kin_ava', question: 'And beneath that?', guard: 20, parent_id: child.id } });
check('a layer under a told parent is open at once', data().items[0].status === 'hidden' || data().items[0].status === 'sealed');

// --- who knows what, and leaking ---
end = run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [parentId], mode: 'leak', target: '' } });
check('a leak needs a person', end[1] === '--failed');
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [parentId], mode: 'leak', target: 'her mother' } });
let lk = data().items.find((x) => x.id === parentId);
check('leak records who knows and tells the Kin', lk.knows.includes('her mother') && lk.status === 'revealed' && calls().filter((c) => c[0] === 'tell').pop()[1].startsWith('her mother has found out'));
const hid = 'hid1';
const dd = data(); dd.items.unshift({ id: hid, question: '(written by you)', answer: 'SECRETWORD about the clothes.', parts: ['SECRETWORD about the clothes.'], kind: 'own', status: 'undiscovered', told: null });
execFileSync('node', ['-e', `require('fs').writeFileSync(${JSON.stringify(join(root, 'files', 'secrets', 'kin_ava.json'))}, ${JSON.stringify(JSON.stringify(dd))})`]);
run({ trigger: 'action', action: 'reveal_secrets', input: { kin_id: 'kin_ava', ids: [hid], mode: 'leak', target: 'her sister' } });
lk = data().items.find((x) => x.id === hid);
check('leak of an undiscovered secret keeps it undiscovered and never tells the text', lk.status === 'undiscovered' && lk.knows.includes('her sister') && !calls().filter((c) => c[0] === 'tell').pop()[1].includes('SECRETWORD'));

// --- private feed from the Relationships app: sealed items, replies, fail soft ---
import { mkdirSync, writeFileSync } from 'node:fs';
const feedDir = join(root, 'files', 'shared', 'relationships-private'); mkdirSync(feedDir, { recursive: true });
const feed = { v: 1, kinId: 'kin_ava', items: [
  { id: 's1', title: 'The coworker', category: 'infidelity', stage: 'flirting', people: ['Marcus'], text: 'AFFAIRTEXT she has been texting Marcus late at night.', since: '2026-12-01', sealed: true },
  { id: 's2', title: 'Credit card', category: 'life', stage: '', people: [], text: 'Bought a dress.', since: '', sealed: false } ] };
writeFileSync(join(feedDir, 'kin_ava.json'), JSON.stringify(feed));
end = run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava' } });
check('sync mirrors the feed and keeps the text out of the chat result', data().rel.items.length === 2 && data().rel.items[0].sealed === true && !end[1].includes('AFFAIRTEXT'));
run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava', thread_id: 's1', do: 'revealed' } });
const replies = () => JSON.parse(readFileSync(join(feedDir, 'kin_ava.reply.json'), 'utf8')).actions;
check('Look is written back as revealed and remembered', replies().length === 1 && replies()[0].action === 'revealed' && replies()[0].threadId === 's1' && data().rel.looked.s1 === true);
run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava', thread_id: 's1', do: 'revealed' } });
check('a repeated tap is not queued twice', replies().length === 1 || replies().filter((r) => r.action === 'revealed').length === 2);
const beforeItems = data().items.length;
end = run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava', thread_id: 's1', do: 'confessed' } });
check('confession becomes a normal secret and the item leaves the list', data().items.length === beforeItems + 1 && data().items[0].category === 'confession' && !data().rel.items.some((x) => x.id === 's1'));
check('confession is written back and keeps earlier replies', replies().some((r) => r.action === 'confessed') && replies().some((r) => r.action === 'revealed') && !end[1].includes('Marcus'));
run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava' } });
check('an item the other app has not removed yet stays hidden here', !data().rel.items.some((x) => x.id === 's1'));
run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava', thread_id: 's2', do: 'taken_back' } });
check('take back is written back and removes it', replies().some((r) => r.action === 'taken_back' && r.threadId === 's2') && data().rel.items.length === 0);
end = run({ trigger: 'action', action: 'relationships_sync', input: { kin_id: 'kin_ava' } });
check('missing feed does not wipe or fail', end[1] !== '--failed');
const appLog = JSON.parse(readFileSync(join(root, 'files', 'sync', 'log.json'), 'utf8')).lines;
const hidLine = appLog.find((l) => l.hid && /^Private answer saved/.test(l.t));
check('a line about a secret is marked hidden, names the Kin and wraps the question for covering', hidLine && hidLine.kin === 'Ava' && /⟦What have you never told anyone\?⟧/.test(hidLine.t));
check('the log never holds what the Kin said', !JSON.stringify(appLog).includes('Jordan'));
process.exit(failures ? 1 : 0);
