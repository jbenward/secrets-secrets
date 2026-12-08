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
process.exit(failures ? 1 : 0);
