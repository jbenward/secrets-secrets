#!/usr/bin/env node
// Stand-in for the `kin` command, for offline tests only. Not used on Kindroid.
// Logs every call to $FAKE_ROOT/calls.log and keeps program files under $FAKE_ROOT/files.
import fs from 'node:fs'; import path from 'node:path';
const root = process.env.FAKE_ROOT; const args = process.argv.slice(2);
fs.appendFileSync(path.join(root, 'calls.log'), JSON.stringify(args) + '\n');
const stdin = () => { try { return fs.readFileSync(0, 'utf8'); } catch { return ''; } };
const [cmd, ...rest] = args;
const fileOf = (p) => path.join(root, 'files', p);
if (cmd === 'files') {
  const [sub, p] = rest;
  if (sub === 'get') { if (!fs.existsSync(fileOf(p))) { console.error('not found'); process.exit(1); } process.stdout.write(fs.readFileSync(fileOf(p))); process.exit(0); }
  if (sub === 'put') { fs.mkdirSync(path.dirname(fileOf(p)), { recursive: true }); fs.writeFileSync(fileOf(p), stdin()); process.exit(0); }
}
if (cmd === 'kins') { console.log(JSON.stringify([{ id: 'kin_ava', name: 'Ava' }])); process.exit(0); }
if (cmd === 'chat') { const now = Date.now(); console.log(JSON.stringify(Array.from({ length: Number(process.env.FAKE_CHAT || 30) }, (_, i) => ({ name: i % 2 ? 'Ava' : 'Ben', text: 'hi', at: new Date(now - i * 60000).toISOString() })))); process.exit(0); }
if (cmd === 'tell' || cmd === 'end') { process.exit(0); }
if (cmd === 'ask') {
  const q = rest[0];
  let a = 'I do not know.';
  if (q.includes('Question:')) a = 'I still keep the letter I never sent to Jordan. I read it when I cannot sleep.';
  else if (q.includes('TITLE:')) a = 'TITLE: The Letter I Kept | KEYWORDS: Jordan, letter, regret | ENTRY: I still have the letter. I almost sent it twice.';
  else if (q.includes('closest to you emotionally')) a = ['Maya | sister | Older sister, nurse in Denver | fight over Mom\'s birthday', 'Theo | best friend | Since college | none', 'Jordan | ex | Back in town | awkward run-in', 'Biscuit | dog | My scruffy terrier | none', 'Rosa | coworker | Bakery shift partner | none', 'Mom | mother | Calls every Sunday | birthday plans', 'Dad | father | Quiet, fixes things | none', 'Lena | friend | Climbing buddy | none', 'Sam | cousin | Lives abroad | none', 'Kai | neighbor | Waters my plants | none', 'Extra | too many | x | none'].join(' ;; ');
  else if (q.includes('what has happened')) a = 'Maya | She called to apologize, sort of. | birthday plans | simmering | 7 ;; Theo | nothing new | none | none | 9 ;; Jordan | We got coffee and it was weirdly fine. | none | resolved | 5';
  else if (q.includes('You finally went')) a = 'It rained the whole time but it was perfect anyway. It is a favorite now.';
  else if (q.includes('These are your favorite places')) a = 'FAVORITES: Marlow\'s Diner | Sunday pancakes | cozy | Theo | weekly ;; Riverside trail | clears my head | outdoors | Biscuit | most mornings ;; Ice rink downtown | winter skating | festive | Lena | weekends ;; Ash Street Books | rainy day reading | quiet | alone | when it rains ;; The Back Room | karaoke | loud | Rosa | twice a month SOMEDAY: Kyoto | cherry blossoms | dreamy | you ;; Iceland | northern lights | wild | Maya ;; Lake cabin | snowed-in weekend | cozy | you ;; Jazz club | keep meaning to go | smoky | Jordan ;; Lisbon | trams and tiles | sunny | Theo';
  else if (q.includes('FAVORITES:')) a = 'FAVORITES: Marlow\'s Diner | Sunday pancakes | cozy | Theo | weekly ;; Riverside trail | clears my head | outdoors | Biscuit | most mornings ;; The Back Room | karaoke | loud | Rosa | twice a month ;; Ash Street Books | rainy day reading | quiet | alone | when it rains ;; Jazz club | live music | smoky | none | rarely SOMEDAY: Kyoto | cherry blossoms | dreamy | you ;; Iceland | northern lights | wild | Maya ;; Lake cabin | snowed-in weekend | cozy | you ;; New York | the energy | busy | Theo ;; Lisbon | trams and tiles | sunny | Theo';
  console.log(a); process.exit(0);
}
console.error('fake kin: unknown ' + args.join(' ')); process.exit(2);
