#!/usr/bin/env node
// Sends only the files the app needs to Kindroid.
//
// `kin send .` uploads everything committed in a repo (every branch, all history), so sending this repo
// directly would also ship dev/ and test/. This copies the files below
// into a fresh one-commit repo in a temp folder and sends that instead.
//
//   KIN_TOKEN=... node dev/publish.mjs            (or: npm run publish)
//   KIN_CLI=/path/to/kin.mjs to use a kin.mjs that is not in the repo root or /tmp/kincli.
//   --dry-run builds the folder and lists it without sending.

import { cpSync, existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

// What the app runs from. Everything else in the repo stays out of Kindroid.
const RUNTIME = ['kin.json', 'main.js', 'package.json', 'README.md', 'src', 'screen'];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dry = process.argv.includes('--dry-run');
const program = process.env.KIN_PROGRAM || 'secrets-secrets';

const out = mkdtempSync(join(tmpdir(), 'kin-publish-'));
for (const p of RUNTIME) {
  if (!existsSync(join(root, p))) throw new Error(`${p} is missing from the repo`);
  cpSync(join(root, p), join(out, p), { recursive: true });
}
const git = (...a) => execFileSync('git', ['-C', out, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const source = (() => {
  try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; }
})();
git('init', '-q', '-b', 'main');
git('add', '-A');
git('-c', 'user.name=publish', '-c', 'user.email=publish@localhost', 'commit', '-q', '-m', `secrets-secrets from ${source}`);

const walk = (d) => readdirSync(d).flatMap((n) => {
  if (n === '.git') return [];
  const f = join(d, n);
  return statSync(f).isDirectory() ? walk(f) : [relative(out, f)];
});
console.log(`Publishing ${walk(out).length} files from ${source}:\n  ${walk(out).join('\n  ')}`);
if (dry) {
  console.log(`(dry run) folder: ${out}`);
  process.exit(0);
}

const cli = [process.env.KIN_CLI, join(root, 'kin.mjs'), '/tmp/kincli/kin.mjs'].find((p) => p && existsSync(p));
if (!cli) throw new Error('kin.mjs not found: download it from the workshop guide, or set KIN_CLI');
if (!process.env.KIN_TOKEN) throw new Error('KIN_TOKEN is not set');
execFileSync(process.execPath, [cli, 'send', '.'], { cwd: out, stdio: 'inherit', env: { ...process.env, KIN_PROGRAM: program } });
