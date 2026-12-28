import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLine, LOG_MAX } from '../screen/lib/synclog.js';
import { shortStatus, PILL_MAX } from '../screen/lib/chrome.js';

test('the log keeps only the newest 50 lines', () => {
  let log = null;
  for (let i = 1; i <= 80; i++) log = addLine(log, `line ${i}`, `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z`);
  assert.equal(log.lines.length, LOG_MAX);
  assert.equal(log.lines[0].t, 'line 31');
  assert.equal(log.lines.at(-1).t, 'line 80');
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
