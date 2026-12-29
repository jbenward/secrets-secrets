import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLine, addLines, makeLine, filterLines, copyText, lineText, cov, clampMax, LOG_MAX } from '../screen/lib/synclog.js';
import { shortStatus, PILL_MAX } from '../screen/lib/chrome.js';

test('the log keeps only the newest lines', () => {
  let log = null;
  for (let i = 1; i <= LOG_MAX + 30; i++) log = addLine(log, `line ${i}`, `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z`);
  assert.equal(log.lines.length, LOG_MAX);
  assert.equal(log.lines[0].t, 'line 31');
  assert.equal(log.lines.at(-1).t, `line ${LOG_MAX + 30}`);
});

test('blank text adds nothing and bad input is tolerated', () => {
  assert.deepEqual(addLine(null, '  ').lines, []);
  assert.equal(addLine({ lines: [null, { t: 5 }, { at: 'x', t: 'ok' }] }, 'next').lines.length, 2);
});

test('the pill text is cut to a short length', () => {
  const long = 'x'.repeat(200);
  assert.equal(shortStatus(long).length, PILL_MAX);
  assert.ok(shortStatus(long).endsWith('…'));
  assert.equal(shortStatus('Ready'), 'Ready');
});

const sample = () => addLines(null, [
  makeLine('Nightly run: 3 Kins to do'),
  makeLine('Asked a question (400 chars); answer 900 chars', { kin: 'Abella' }),
  makeLine('ask failed: timeout', { kin: 'Bree', bad: true }),
  makeLine('Sent aliases (200)'),
]);

test('typing a name keeps only that Kin\'s lines, general lines drop out', () => {
  const lines = sample().lines;
  assert.deepEqual(filterLines(lines, { query: 'abella' }).map(lineText), ['Abella: Asked a question (400 chars); answer 900 chars']);
  assert.equal(filterLines(lines, { query: '' }).length, 4);
  assert.equal(filterLines(lines, { query: 'nobody' }).length, 0);
});

test('problems only keeps the marked lines, and it combines with the filter', () => {
  const lines = sample().lines;
  assert.deepEqual(filterLines(lines, { problems: true }).map(lineText), ['Bree: ask failed: timeout']);
  assert.equal(filterLines(lines, { problems: true, query: 'abella' }).length, 0);
});

test('copying gives one line each with the Kin\'s name and problems marked', () => {
  const out = copyText(sample().lines).split('\n');
  assert.equal(out.length, 4);
  assert.match(out[2], /\[problem\] Bree: ask failed/);
});

test('hidden lines start with the tag, cover what was wrapped, and keep the Kin\'s name readable', () => {
  const l = makeLine(`Uncovered ${cov('Jodie')} (snoop, not caught)`, { kin: 'Abella', hid: true });
  assert.equal(lineText(l, true), '🔒 Abella: Uncovered •••••• (snoop, not caught)');
  assert.equal(lineText(l, false), '🔒 Abella: Uncovered Jodie (snoop, not caught)');
});

test('while covered, searching a hidden name finds nothing and copying leaks nothing; her own name still works', () => {
  const lines = addLines(null, [makeLine(`Uncovered ${cov('Jodie')}`, { kin: 'Abella', hid: true }), makeLine('Sent aliases (200)')]).lines;
  assert.equal(filterLines(lines, { query: 'jodie', covered: true }).length, 0);
  assert.equal(filterLines(lines, { query: 'jodie', covered: false }).length, 1);
  assert.equal(filterLines(lines, { query: 'abella', covered: true }).length, 1);
  assert.ok(!copyText(lines, { covered: true }).includes('Jodie'));
  assert.ok(copyText(lines, { covered: false }).includes('Jodie'));
});

test('how many lines are kept can be changed, within limits, and survives new lines', () => {
  assert.equal(clampMax(5), 20);
  assert.equal(clampMax(99999), 2000);
  assert.equal(clampMax('abc'), LOG_MAX);
  let log = { max: 30, lines: [] };
  for (let i = 0; i < 50; i++) log = addLines(log, [makeLine(`n${i}`)]);
  assert.equal(log.lines.length, 30);
  assert.equal(log.max, 30);
});

test('a Kin moved to her backup and put back are logged with her name', async () => {
  const { logArchive, setRunner, flush } = await import('../src/runlog.js');
  let saved = null;
  setRunner((args, input) => { if (args[1] === 'put') { saved = JSON.parse(input); return ''; } throw new Error('no file'); });
  logArchive({ gone: ['k1'], kinNames: { k1: 'Dana', k2: 'Eve' }, offers: [{ id: 'k2', people: 3 }] }, { archived: ['k1'], restored: ['k2'], problems: ['k9: archive did not read back'] });
  flush();
  const t = saved.lines.map((l) => `${l.kin || '-'}|${l.bad ? 'bad|' : ''}${l.t}`);
  assert.ok(t.some((x) => x.startsWith('Dana|') && /moved to the backup/.test(x)));
  assert.ok(t.some((x) => x.startsWith('Eve|') && /put back from the backup/.test(x)));
  assert.ok(t.some((x) => x.startsWith('Eve|') && /waiting for your answer/.test(x)));
  assert.ok(t.some((x) => x.startsWith('-|bad|') && /Backup problem/.test(x)));
});

test('the hidden detail is stored in the file (not saved covered); only the screen covers it', async () => {
  const { log, cov, setRunner, flush } = await import('../src/runlog.js');
  let saved = null;
  setRunner((args, input) => { if (args[1] === 'put') { saved = JSON.parse(input); return ''; } throw new Error('no file'); });
  log(`Uncovering ${cov('Jodie')} (snoop)`, { hid: true });
  flush();
  assert.equal(saved.lines.at(-1).t, 'Uncovering ⟦Jodie⟧ (snoop)');
  assert.equal(saved.lines.at(-1).hid, true);
});
