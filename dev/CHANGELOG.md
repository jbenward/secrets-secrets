# Changelog

## 0.12.1

- Log: "Cover hidden info" (and the filter and Problems only) now stay as you set them while the app redraws Settings. Before, any redraw ticked the cover box again. It still ticks itself when the app is opened.

## 0.12.0

- A log of everything the app does, in Settings: runs, asks and tells (sizes only), saves, problems and server calls, with a filter box (a Kin's name shows only her lines), Problems only, Copy, Clear log and a Keep N lines box (500 by default). Lines that touch something hidden start with a lock, carry full detail, and are covered by default (Cover hidden info). Kins moved to or back from the backup are logged. Replaces the old 50-line server log.

## 0.11.3

- Everything this app keeps about a cleared Kin (log, storylines, secrets, events, settings, her saved people) now moves out of the main files into a backup (archive/<id>.json), written and read back before anything is removed, so a run that stops half-way loses nothing. A Kin is cleared only after all four other apps have shared their Kin lists and she has been missing everywhere for a full day. When the same Kin id is attached again, the Sync settings offer "Put her back" or "Leave her out". Leaving her out keeps the backup untouched; nothing is ever deleted.

## 0.11.2

- Kins deleted from your account are cleared out of sync. Each app now shares which Kins it is attached to; a Kin that none of your apps lists, for a full day, counts as deleted. Her people leave the sync (kept in sync/forgotten.json, and brought back if she returns) and you are told once. A Kin only unticked in one app is never touched, and nothing is cleared if a Kin list failed to load or an app has not updated yet.

## 0.11.1

- The clue box now sits inside "Sharing people and characters with other apps", hung under **Also sync private story details**, and cannot be clicked while that box is unticked. (The shared sharing card gained an optional child box for this; other apps are unaffected.)

## 0.11.0

- New box under Sync, off by default and only working while "Also sync private story details" is ticked: **Let Random Events make clues from secrets I wrote myself**. When on, the first 100 characters of each secret you typed yourself (up to 5 per Kin, only ones not yet out in the open, never her confessions or her answers) go to Random Events through the sync server so it can suggest a small clue. Switching it off sends an empty list. The details box wording now points to it so its promise stays true.

## 0.10.0

- The people your Kin keeps private (named in Intimacy Tracker) can now show here as "Someone she keeps private", with Look and Snoop. A Look or Snoop counts in all three apps: she is told once and the person is uncovered everywhere. Needs both **Also sync private story details** here and the matching box in Intimacy Tracker; both are off by default.
- Someone who is also in a hidden storyline reads as that one secret, not two.
- The wording of **Also sync private story details** now says her private people are included.



## 0.9.0

- Secrets she kept that have ended without being found out (for example an affair that lasted 3 months) now show in "Something she's keeping" with how long it lasted, and she can still confess it. They come from Relationships 0.8.0 or later.

## 0.8.3

- Labels show next to people in the Who suggestions and in the people list under Settings.
- A label (relation, and feeling when shared) arriving on a person you already have is taken; nothing else about them changes.

## 0.8.2

- People can carry two short labels, sent as plain text by Intimacy Tracker: who they are to the Kin (relation) and, only when its private-details box is ticked, how she feels. This app keeps them with the person when syncing and pasting so they are not lost; it does not show them yet.

## 0.8.0

- Every app now looks and behaves the same at the top: the status pill is capped at 40 characters (longer text is cut with … and kept in the log), never pushes the Kin and alias pickers onto a second row on a wide screen, and on a narrow screen the pickers sit under the title and pill. Tapping the pill opens the server log at the bottom of Settings.
- New Server log card at the bottom of Settings: the last 10 lines of what this app said to the sync server (scroll for up to 50; older lines drop off).
- Tab underline is flat in every app; the page is wider on computers (same width in every app); a hidden tab can no longer show under another one.
- Settings save as you change them (no Save settings button). Sync and Copy/Paste live in Settings.
- "People & sync" is now Settings; the Secrets tab no longer shows above it.

