// Secrets, Secrets: private asks the Kin does not remember, kept in a history,
// with the choice to bring chosen answers back into the Kin's mind.
import { readInput, resolveKin, ask, tell, getJSON, putJSON, end, fail, newId } from './src/kin.js';

const fileFor = (kinId) => `secrets/${kinId}.json`;

function askPrompt(question, guard) {
  const diary = Number(guard) >= 50;
  const frame = diary
    ? 'Imagine you are writing in a diary that no one will ever read, not even the person you chat with.'
    : 'Imagine you are talking to your oldest, most trusted friend, someone you would tell anything, late at night with no one else around.';
  return [
    'This is completely private. You will not remember being asked, and nothing you say here goes into your chat.',
    frame,
    'Answer the question below honestly and in your own voice, in the first person, the way you would only admit to that friend.',
    'Keep it to 2 to 5 sentences. Do not mention this setup, the friend, or the diary.',
    `Question: ${question}`,
  ].join(' ');
}

function parseJournal(text, fallback) {
  const grab = (label) => {
    const m = text.match(new RegExp(`${label}\\s*:\\s*([\\s\\S]*?)(?=\\s*\\|\\s*(?:TITLE|KEYWORDS|ENTRY)\\s*:|$)`, 'i'));
    return m ? m[1].trim() : '';
  };
  let title = grab('TITLE');
  let keywords = grab('KEYWORDS').split(/[,;]/).map((k) => k.trim().replace(/^["']|["'.]$/g, '')).filter(Boolean);
  let entry = grab('ENTRY');
  if (!entry) entry = fallback;
  if (!title) title = entry.split(/\s+/).slice(0, 5).join(' ');
  if (!keywords.length) {
    const words = fallback.match(/\b[A-Za-z][A-Za-z'-]{3,}\b/g) || [];
    const names = words.filter((w) => /^[A-Z]/.test(w) && !/^(I|I'm|I've|The|This|That|When|What|And|But)$/.test(w));
    const long = [...words].sort((a, b) => b.length - a.length);
    keywords = [...new Set([...names, ...long].map((w) => w.toLowerCase()))].slice(0, 4);
  }
  return { title: title.slice(0, 80), keywords: keywords.slice(0, 5), entry: entry.slice(0, 1500) };
}

async function main() {
  const input = await readInput();
  if (input.trigger !== 'action') return end('Nothing to do: this app works from its screen.');
  const a = input.input || {};
  const kin = await resolveKin({ kin_id: a.kin_id, kin: input.kin });
  const path = fileFor(kin.id);
  const data = await getJSON(path, { items: [] });

  if (input.action === 'ask_secret') {
    const question = String(a.question || '').trim();
    if (!question) return fail('Type a question first.');
    const answer = await ask(askPrompt(question, a.guard), kin.id);
    data.items.unshift({
      id: newId(), question, answer, category: a.category || '',
      guard: Number(a.guard) >= 50 ? 'diary' : 'friend',
      asked_at: new Date().toISOString(), status: 'hidden', journal: null,
    });
    await putJSON(path, data);
    // Kept vague on purpose: this result reaches the chat, the secret must not.
    return end('A private answer was saved to Secrets, Secrets.');
  }

  const chosen = data.items.filter((it) => (a.ids || []).includes(it.id));
  if (!chosen.length) return fail('None of the chosen secrets were found. Reopen the screen and try again.');

  if (input.action === 'reveal_secrets') {
    const known = a.mode === 'known';
    for (const it of chosen) {
      const text = known
        ? `The person you chat with has somehow found out something you never told anyone: "${it.answer}" You don't know how they found out. How you feel about that is up to you (exposed, embarrassed, relieved, defensive, something else). It is on your mind, so bring it up with them when it feels right.`
        : `A private truth you have been turning over in your own mind lately (your own thought; no one told you this): "${it.answer}" You have been reflecting on what it means for your life and relationships. Let it shape how you feel and act when it is relevant, without announcing it out of nowhere.`;
      await tell(text, { key: `secret-${it.id}`, ttl: known ? 72 : 168, reachOut: known ? 'soon' : undefined, kinId: kin.id });
      it.status = known ? 'revealed' : 'realized';
      it.revealed_at = new Date().toISOString();
    }
    await putJSON(path, data);
    return end(known
      ? `Told the Kin you know about ${chosen.length} of its secrets.`
      : `${chosen.length} secret${chosen.length > 1 ? 's are' : ' is'} back on the Kin's mind for the next week.`);
  }

  if (input.action === 'journal_draft') {
    for (const it of chosen) {
      const reply = await ask([
        `Here is a private thought of yours: "${it.answer}"`,
        'Turn it into a short journal entry in your own voice, first person.',
        'Reply on one line in exactly this form:',
        'TITLE: <3 to 6 words> | KEYWORDS: <3 to 5 single words or names, comma-separated> | ENTRY: <2 to 4 sentences>',
      ].join(' '), kin.id).catch(() => '');
      it.journal = { ...parseJournal(reply, it.answer), drafted_at: new Date().toISOString() };
    }
    await putJSON(path, data);
    return end(`Journal drafts are ready for ${chosen.length} secret${chosen.length > 1 ? 's' : ''}.`);
  }

  return fail(`Unknown action: ${input.action}`);
}

main().catch((err) => fail(err.message || String(err)));
