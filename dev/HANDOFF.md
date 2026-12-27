# Handoff: Secrets, Secrets

A Kindroid App (program) for Ben Ward's Kins. Read this whole file before changing anything.

## Status (Dec 8, 2026)

- **Sent to Kindroid 2026-12-08** (Kindroid was reachable from the cloud, Path A) and Allowed by Ben. Offline tests pass. Manifest schema keywords (`maxLength`, `enum`, etc.) are accepted by `kin send`.
- **Fixed 2026-12-08:** the screen's Kin picker reset to nothing when the host re-sent the `kins` message; `initKins` now ignores empty or unchanged lists. Fixed in all three sister apps.
- **Still open:** the numbered questions below that need a real run (no runs recorded yet when this was written).
- **First job:** send it in, then confirm the open questions below against real behavior.
- **GitHub:** `jbenward/secrets-secrets` (public), branch `main`.
- **Kindroid program name:** `secrets-secrets`.
- **Sister apps:** `jbenward/other-life` and `jbenward/kins-go-places`. They share `src/kin.js`, `screen/bridge.js`, `screen/style.css` and the test kit, so if you fix one of those, fix it in all three.
- **Platform reference:** https://downloads.kinusercontent.com/workshop/GUIDE.md. Read it before changing anything. It is the only authority on the manifest, the `kin` command and the screen messages.
- **Original design:** the user's Claude Doc "Kindroid App Proposals", https://claude.ai/artifact/Y7RgatdWSTV5ToSpQAguLZ. It has the proposal and mock-ups.

## Rules

- **The key:** never write `KIN_TOKEN` (starts `kk_`) to any file, commit or log. Ask the user for it and set it only in the environment.
- **Program name:** always `KIN_PROGRAM=secrets-secrets`. **Never use `random-events`.** That is the user's separate, existing app, and sending to it replaces its code.
- **Order of work:** commit, push to GitHub `main`, then `kin send .`. `send` uploads only what is committed.
- **Allow step:** the app reads the Kin (`kin:read`), so each new version waits for the user to press Allow. That is in Kindroid → Apps → "Waiting for you". Tell the user when that's needed.

## Step 0: can you reach Kindroid?

```sh
curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs && node kin.mjs programs
```

`kin.mjs` is the CLI; don't commit it.

- **If it lists programs (or an empty list): use Path A.**
- **If the download fails, or `kin` says it could not reach the platform: use Path B.** Tell the user in one line, and that they'll need to send it from their PC.

### Path A: real Kindroid

1. **Rehearse locally.** Set `KIN_MOCK=/tmp/try.jsonl` and run an action, for example:
   ```sh
   echo '{"trigger":"action","action":"ask_secret","input":{"question":"test"},"kin":"x"}' | KIN_MOCK=/tmp/try.jsonl KIN_MOCK_ASK="an answer" PATH="$PWD:$PATH" node main.js
   ```
   This needs a `kin` executable on PATH. If none exists, create a wrapper script named `kin` that runs `node kin.mjs "$@"`, or set `KIN_BIN` to it. `src/kin.js` honors `KIN_BIN`. Then read `/tmp/try.jsonl` to see the exact `kin` calls.
2. **Send it:** `export KIN_TOKEN=... KIN_PROGRAM=secrets-secrets`, then `kin send .`. Expect `pending`; ask the user to press Allow.
3. **Run it for real.** After Allow, have the user open the screen and ask one question. Then run `kin runs secrets-secrets` and check the result.
4. **Settle the open questions** below, fix what's wrong, and repeat 1–3.

### Path B: offline

- **Logic:** `node test/smoke.mjs` runs `main.js` against `test/fake-kin.mjs`, a stand-in `kin` that keeps files under a temp folder. All checks should print `ok`.
- **Screen:** run `python3 -m http.server 8765` from the repo root, then open `http://localhost:8765/test/host.html`. That page answers the screen's messages from memory; `LOG` in its console holds every message. For screenshots, use Playwright (`python3 -m playwright install chromium`).
- **Your own runs:** `FAKE_ROOT=$(mktemp -d) KIN_BIN=$PWD/test/fake-kin.mjs node main.js <<< '<trigger json>'`.
- **Limits:** the fake answers fixed text and accepts any arguments. Passing here proves the logic, not the real platform. Say so when you report.

## What the app does

You ask a Kin private questions it answers "as to its oldest friend" (or a diary) without remembering. Answers are kept in a history. Ticked answers can be brought back, as a private realization or as "you know". They can also be turned into journal-entry drafts with keywords.

## Files

| File | Role |
| --- | --- |
| `kin.json` | Manifest. No triggers (screen-driven); three user-only actions; grant `kin:read`. |
| `main.js` | The run entry. Handles `ask_secret`, `reveal_secrets`, `journal_draft`. |
| `src/kin.js` | Wrapper around the `kin` command: `ask`, `tell`, `files get/put`, `kins`, `chat`, `end`/`fail`. Shared with the sister apps. |
| `screen/index.html`, `app.js` | The panel: Kin chooser, guard slider, starter chips, question box, status line, history with checkboxes, bring-back mode, journal drafts editor. |
| `screen/bridge.js` | The postMessage request/response layer, using an `id` on every request. Shared. |
| `screen/style.css` | Phone-first, light and dark. Shared. |
| `test/` | `fake-kin.mjs`, `smoke.mjs`, `host.html` (offline kit). |

## Actions (all `by: ["user"]`, used only from the screen)

- **`ask_secret {kin_id?, question, guard 0–100, category?}`**
  - Runs `kin ask` with a confidential framing: guard < 50 is "oldest friend", ≥ 50 is "diary".
  - Saves the answer with status `hidden`.
  - **The `kin end` text must never contain the secret**, because action results are shown in the chat and given to the Kin.
- **`reveal_secrets {kin_id?, ids[], mode: "private"|"known"}`**
  - Runs one `kin tell` per secret, with `--key secret-<id>`.
  - Private: ttl 168 h, no reach-out, status `realized`.
  - Known: ttl 72 h, `--reach-out soon`, status `revealed`.
- **`journal_draft {kin_id?, ids[]}`**
  - Runs `kin ask` for `TITLE: … | KEYWORDS: … | ENTRY: …`, parsed by `parseJournal`. There is a fallback if the format is off.
  - Programs can't write Kindroid journals, so the user copies the draft in by hand.
  - The screen can edit the draft and save, or download it as `.txt`.

Kin id resolution: `input.kin_id` (sent by the screen), else the trigger's top-level `kin`, else the first of `kin kins`.

## Data (program files)

`secrets/<kin id>.json`:
```json
{ "items": [ { "id": "…", "question": "…", "answer": "…", "category": "fears", "guard": "friend|diary",
  "asked_at": "ISO", "status": "hidden|realized|revealed", "revealed_at": "ISO",
  "journal": { "title": "…", "keywords": ["…"], "entry": "…", "drafted_at": "ISO" } } ] }
```

Newest is first. The screen deletes items by writing this file itself.

## Open questions: confirm on the first real run

1. **`kin files put <path>`:** does it take the body on stdin? `putJSON` tries stdin first, then falls back to `put <path> <localfile>`. Check `kin --help`, or the mock log, and delete the wrong branch.
2. **`kin files get <path>`:** does it print the contents to stdout?
3. **`kin kins --json`:** what is the output shape? It is parsed as an array or `{kins: […]}`, with a text fallback.
4. **Action input:** where does a screen-started action put the Kin? The screen sends `kin_id` explicitly to be safe.
5. **Input schemas:** does the manifest schema accept `maxLength`, `minimum`, `maximum` and `enum`? (The guide bans only `pattern`, `format` and `$ref`.) If `kin send` refuses them, remove them.
6. **`files.read` body:** in the screen, is it always a string? `bridge.js` also handles a Blob.
7. **Reveal chat output:** does a screen-started action's result show up in the chat? If it does, make sure the reveal and journal results read fine there.

## Update 2026-12-26 (branch claude/project-thread-00gtlo)

- Limits (guide): `kin ask` answer ~1,900 chars; `kin tell` 1,000 chars, up to 7 days. `src/tells.js` splits long text at sentences into keyed tells (`secret-<id>`, `secret-<id>-2`...) and `retire` withdraws them with `--ttl 0`.
- `ask_secret` takes `lens`, `length`, `parts` (chapters, chained in one run). Items keep `parts`, `lens`, `told {mode,target,text,parts}`, `pinned`.
- `reveal_secrets` modes: private, known, worry, desire, grudge, rumor, discover, tease, plant, retire, with `target`, `text`, `reach_out`, `pin`. Undiscovered items are written from the screen (status `undiscovered`).
- Schedule trigger `0 4 * * 1` re-tells pinned items (no model call).
- Unverified on a real run: how well a Kin holds back a planted secret, whether the schedule trigger needs new approval.

## Who knows what and chained secrets (2026-12-27)

- `knows: [names]` per item (screen edits it directly); the Kin's own knowledge comes from `status`. `reveal_secrets` mode `leak` needs a `target`: if the item is undiscovered/planted/teased it sends the `watched` frame (no secret text), else the `leak` frame; both add the person to `knows` and `known` adds its target too.
- `ask_secret` with `parent_id` asks one layer deeper (`depth` max 4, `parent_id`, parent `children`). New layer is `sealed` while the parent is untold; `reveal_secrets` (any mode except tease/watched) unlocks its children. Sealed items can't be told.
- Not built: turning a leak into a Random Events event (needs a change in the shared transfer format, owned by the Random Events thread).

## Private feed from the Relationships app (2026-12-27)

- Action `relationships_sync {kin_id, thread_id?, do?: revealed|confessed|taken_back}` reads `shared/relationships-private/<kin id, non [A-Za-z0-9_-] -> _>.json` (never `shared/relationships/`, the public feed) and mirrors it into `data.rel` in `secrets/<kin>.json`, kept apart from `items` and out of Copy everything. Replies are appended (ids kept, never rewritten) to `<same>.reply.json`; unwritten ones wait in `rel.pending`. `rel.done` hides items the other app hasn't removed yet. `confessed` asks the Kin for a first-person confession and saves it as a normal secret (category `confession`).
- The screen syncs once per Kin per open (and on Check now). Fails soft: no feed means nothing shown. Unverified: that a run can read/write `shared/` for this program (guide says all the person's own programs can).

## Ideas not built yet (from the proposal)

- **Re-ask later:** ask the same question a month on and show both answers side by side.
- **Tell refresh:** realizations expire after 7 days, the platform maximum. A weekly refresh could re-tell ones the user pins. That would need a schedule trigger, so it costs a run a week.

## Aliases and transfer (2026-12-27)

`screen/lib/aliases.js` and `screen/lib/transfer.js` are the same files as in Random Events and The Other Life of a Kin (keep them identical). Aliases are one global list saved in `aliases.json`. Between apps, Copy everything puts a headed, delimited block on the clipboard (all aliases with details, and every Kin's people as The Other Life keeps them); Paste reads it (if the frame blocks clipboard reads, a box imports as soon as text is pasted into it) and merges. People are saved in `people.json` and feed the Who boxes. Secrets get `alias_id` / `alias_name`; the ask prompt names the alias (friend frame only) and "You know" with no Who uses it. Unverified on the platform: that a screen can read the clipboard from a button press (iPhone and desktop).
