// Runs one request against the kin-sync server and prints the result as JSON. Started by src/sync.js.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { keyBytes } from '../screen/lib/synckey.js';

const req = JSON.parse(readFileSync(0, 'utf8'));
const raw = keyBytes(req.key);
const derive = (info, len) => Buffer.from(hkdfSync('sha256', raw, 'kin-sync-v1', info, len));
const box = derive('box', 32).toString('hex');
const aes = derive('aes', 32);
const headers = { 'x-app': String(req.app || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32), 'x-kin': String(req.kinId || '-'), 'x-src': req.src === 'user' ? 'user' : 'auto', 'x-ver': String(req.ver || '') };

function seal(value) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', aes, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return Buffer.concat([iv, ct, c.getAuthTag()]).toString('base64');
}
function open(blob) {
  const b = Buffer.from(blob, 'base64');
  const d = createDecipheriv('aes-256-gcm', aes, b.subarray(0, 12));
  d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8'));
}
const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);

// Each answer carries a short `log` line for the app's log, and `hid: true` when the item is something hidden or secret
// (the screen covers those lines by default). It names the kind of item and the result, never what was in it.
const KIND = String(req.kind || '').slice(0, 40);
const HID = /hidden|private|secret|look|snoop|clue|surpris|affair|reply/i.test(KIND);
try {
  if (req.op === 'put') {
    const r = await fetch(`${req.base}/v1/${box}/${safe(req.kind + '.' + req.id)}`, {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ kind: req.kind, blob: seal(req.value) }),
    });
    console.log(JSON.stringify({ hid: HID, ok: r.ok, log: r.ok ? `Sent ${KIND} (${r.status})` : `Server refused ${KIND} (${r.status})` }));
  } else if (req.op === 'list') {
    const r = await fetch(`${req.base}/v1/${box}?kind=${encodeURIComponent(req.kind)}`, { headers });
    const j = await r.json();
    const items = [];
    let bad = 0;
    for (const it of j.items || []) {
      try {
        items.push({ id: String(it.id).slice(String(req.kind).length + 1), created: it.created, value: open(it.blob) });
      } catch { bad++; }
    }
    if (bad) await fetch(`${req.base}/v1/report`, { method: 'POST', headers }).catch(() => {}); // counts a failure, nothing more
    console.log(JSON.stringify({ hid: HID, items, log: `Fetched ${items.length} ${KIND} item${items.length === 1 ? '' : 's'}${bad ? `, ${bad} could not be read (wrong key?)` : ''} (${r.status})` }));
  } else {
    console.log(JSON.stringify({ ok: false, log: 'Unknown request' }));
  }
} catch (err) {
  console.log(JSON.stringify({ ok: false, items: [], log: `Could not reach the server: ${String(err?.cause?.code || err?.message || err).slice(0, 80)}` }));
}
