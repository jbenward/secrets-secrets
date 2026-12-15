# Secrets, Secrets

> Every Kin has things it would only tell its oldest friend. Ask private questions that your Kin answers in confidence, then forgets being asked, so nothing lands in the chat. Keep the answers in a history. Then choose what comes back: let a secret slowly dawn on the Kin as its own realization, or tell it you found out and watch it squirm. Great for fear, crushes, guilt, grudges, backstory digging, or drama, and it can draft journal entries for you to paste in. Handle with care.

## Basic usage

1. Open the app and pick a Kin.
2. Set the guard level, then type a question (or tap a starter) and press **Send**. The answer is saved in the app and never put in the chat.
3. Open **History**, tick the secrets you want to use, and choose what to do with them (see below).

## Features

- **Ask**: a private question answered "to its oldest friend" (low guard) or "in its diary" (high guard). The Kin does not remember being asked.
- **Starters**: tap-to-fill questions for fears, crushes, guilt, grudges and more.
- **History**: every answer, newest first, with its question tucked under it and a status badge (Hidden, Realized, You know).
- **Send selected**: bring secrets back as a *private realization* (the Kin starts thinking about it on its own for about a week) or *You know* (the Kin is told you found out, and will likely bring it up).
- **Journal draft**: the Kin writes a title, 3 to 5 keywords and a short entry for each ticked secret. Kindroid doesn't let apps write to a Kin's journal, so these are drafts only: tap **Copy** (or **Copy all**) and paste them into the Kin's journal yourself to keep them for good.

## How you might use it

Dig into a backstory the Kin hasn't told you, find out what it really thinks, set up a reveal scene, or write the answers into its journal so they stay canon.

## Technical notes

Uses `kin:read` only. Each ask, reveal or journal draft is one short run. Data: `secrets/<kin id>.json` in the program's folder. See `dev/HANDOFF.md` for design details.

## Sending to Kindroid

`kin send .` uploads everything committed in a repo, every branch included, so don't send this repo directly. `dev/publish.mjs` copies only the files the app runs from (`kin.json`, `main.js`, `package.json`, `README.md`, `src/`, `screen/`) into a fresh one-commit repo and sends that. `dev/` and `test/` stay on GitHub only.

```
node dev/publish.mjs --dry-run        # list what would be sent
KIN_TOKEN=... node dev/publish.mjs    # send (needs kin.mjs in the repo root, /tmp/kincli, or KIN_CLI)
```
