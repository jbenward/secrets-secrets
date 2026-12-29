# Secrets, Secrets

> Every Kin has things it would only tell its oldest friend. Ask private questions your Kin answers in confidence, then forgets being asked, so nothing lands in the chat. Ask for secrets, memories, worries, desires, dreams or rumors, as short answers or long stories in several parts. Then choose what comes back: a private realization, a worry, a desire, a grudge, or "I know". Write secrets the Kin hasn't discovered yet and let them surface mid-story. Handle with care.

## Basic usage

1. Open the app and pick a Kin.
2. Choose a kind (Secret, Memory, Worry, Desire, Dream, Rumor), a length and how many parts, then type a question (or tap a starter) and press **Send**. The answer is saved in the app and never put in the chat.
3. Open **History**, tick a secret, pick **Bring back as**, name who it concerns, edit the wording if you like, and press **Send selected**.

## Features

- **Same header in every app.** Working Kin (listed A to Z, opens on the Kin you came from), My alias, a coloured status pill (green fine, purple working, amber waiting for you, red needs attention), and a **How to use** tab with the basics and tips for getting the most out of the app together with the others.
- **Aliases tab: which Kin knows you as whom.** A grid with one row per alias and one column per Kin. Tick the Kins that know an alias (All and None tick a whole row). A Kin is only told about, and only matches names to, the aliases ticked for her, so if several Bens exist and only one is ticked for Abella, "Ben" means that one. Every alias starts ticked for every Kin (and so does a Kin you add later) until you untick, so nothing changes by itself. The ticks sync with your aliases by Kin id, scrambled with your sync key like everything else.
- **A log of everything the app does** (bottom of Settings; tap the status pill at the top to jump there). Runs, questions and tells to your Kins (sizes only, never what was said), saves, problems and what it says to the sync server, newest at the bottom. A line about one Kin starts with her name: type a name in the filter box (top right of the log) to see only her lines. Anything touching something hidden or secret starts with a lock, is logged in full so you can find faults, and shows its names and text as dots while **Cover hidden info** is ticked (it ticks itself again each time the app opens; the filter and Copy use what is on screen, so a covered name can't be searched for). Options under the log: Problems only, how many lines to keep (500 by default), Copy, Clear log. Moving a Kin to her backup and putting her back are logged too.
- **Sync between your apps (optional)**: make a sync key in the app (or paste the one from another app) and your characters (aliases, and which Kins know each) and the people in your Kins' lives follow you between your Kin apps through the sync server, kin-sync.kinapps-sync.workers.dev. It is scrambled with your key before it leaves, so the server can't read it, and it keeps items 7 days. Set it for all Kins, or override one Kin. The server only counts, anonymously, how many people and Kins use these apps, how often, which app version, and whether a sync failed. Off until you make a key. Once a key is set it also syncs by itself in the background, and the server sees which app, Kin id and version is talking. Hidden storylines from Relationships (and your answers to them), and the people she keeps private if Intimacy Tracker's own box is also ticked (names only, covered until you Look or Snoop; a Look or Snoop counts in the other apps too), cross the server only if you tick **Also sync private story details**: off by default; they pass through the maker's server, scrambled with your key, readable by anyone who has your key. If every copy of the key is lost it can't be recovered; make a new one. People also carry one label for who they are to her (Parent, Colleague...) from Intimacy Tracker; the one-word feeling (Friend, Wary...) travels only with **Also sync private story details** ticked, never her sentences.
- **Ask**: a private question answered "to its oldest friend" (low guard) or "in its diary" (high guard). The Kin does not remember being asked.
- **Kinds, length, parts**: Short, Medium or Long answers (up to about 1,900 characters), and up to 4 parts that continue one account like chapters.
- **Starters**: tap-to-fill questions for each kind.
- **Write your own**: add a secret you invent, including ones the Kin hasn't discovered yet.
- **Bring back as**: Private realization, Worry, Desire, Grudge, Rumor, You know (the Kin is told someone found out). Each takes a "who" (who it fears finding out, who it's against, who found out) and editable wording. Long text is split over several tells so nothing is cut off.
- **Undiscovered secrets**: *Let it surface by itself* tells the Kin about a hidden event it doesn't know yet, to bring out when the story fits (a text arrives, a time skip). *Tease* gives it a vague unease with no details. *Discover it now* has it find out and react. *Take it back* withdraws anything told.
- **Who knows what**: each secret lists who knows it (the Kin, plus people you add, with suggestions from your Other Life people). **Leak to someone** tells the Kin that person found out; if the Kin doesn't know the secret yet, it only notices that person acting differently and the secret is never told.
- **Go deeper (chained secrets)**: ask the Kin what is underneath a secret. The deeper layer (up to 4) stays sealed until you bring the secret above it back to the Kin, then unlocks. Peek with "Unlock now".
- **Clues for Random Events (optional)**: a box under "Also sync private story details" (in the sharing card), off by default and unclickable until that box is ticked, lets Random Events turn the first 100 characters of secrets you wrote yourself into a clue suggestion (a hotel keycard on the coffee table). Nothing else from your secrets is sent.
- **Secrets she's keeping**: if you also use the Relationships app, its hidden storylines appear here, sealed ("Something she's keeping") until you tap Look. **She confesses** has her tell you in her own voice and saves it as a secret; **Take it back** removes it. These never go into Copy everything. Ones that already ended without being found out show with how long they lasted, and she can still confess them.
- **Message me / Keep fresh weekly**: ask the Kin to reach out about it, and re-tell it every Monday at 4 AM so it doesn't expire after 7 days.
- **Aliases**: pick who you're chatting as. The list is the same for every Kin (with the Kindroid name and other names your Kin might call you, so she connects "Mr. Ward" with "Ben Ward"). In Random Events, **Make a secret** on a recap copies it, and Paste here adds it to your history. Copy and Paste buttons move your aliases, and the people from The Other Life of a Kin (offered as suggestions in the Who boxes), between your Kin apps. Secrets are told to an alias, the Kin knows who is confiding, and "You know" defaults to that alias.
- **History**: every answer, newest first, with status badges. It shows the chosen alias's secrets (tick All aliases for the rest).
- **Journal draft**: the Kin writes a title, keywords and a short entry for each ticked secret to paste into its journal yourself (apps can't write to Kindroid journals).

## How you might use it

Dig into a backstory, set up a worry or a reveal scene, plant something that happens "off-screen", or write answers into the journal so they stay canon.

## Technical notes

Uses `kin:read` only. Each ask (one run, one model call per part), reveal or journal draft is one short run. A weekly run only re-tells pinned items (no model call). Tells last at most 7 days. Data: `secrets/<kin id>.json` in the program's folder. See `dev/HANDOFF.md` for design details.

## Sending to Kindroid

`kin send .` uploads everything committed in a repo, every branch included, so don't send this repo directly. `dev/publish.mjs` copies only the files the app runs from (`kin.json`, `main.js`, `package.json`, `README.md`, `src/`, `screen/`) into a fresh one-commit repo and sends that. `dev/` and `test/` stay on GitHub only.

```
node dev/publish.mjs --dry-run        # list what would be sent
KIN_TOKEN=... node dev/publish.mjs    # send (needs kin.mjs in the repo root, /tmp/kincli, or KIN_CLI)
```
