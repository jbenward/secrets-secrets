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
process.exit(failures ? 1 : 0);
