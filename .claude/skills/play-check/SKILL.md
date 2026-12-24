---
name: play-check
description: Play one Learn to play match on a fresh game host and save screenshots of the product client (/play/) for the Corp, the Runner, and a spectator, at phone and desktop widths, at the opening, each new turn, each run, each access, and the end, and runs an axe-core accessibility check (WCAG 2.2 AA) on each. Writes a contact sheet to look at and attach as proof. Use at the end of a product UI slice, before its PR, when asked to show how the board looks across a match, or to compare the board before and after a change.
---

# /play-check

The script lives in the workspace and drives the game in `netrunner-game` (or a worktree of it):

```
node .claude/skills/play-check/play-check.mjs                     # default: netrunner-game, all seats, both widths
node .claude/skills/play-check/play-check.mjs --game <worktree>   # a worktree of the game
node .claude/skills/play-check/play-check.mjs --out <dir> --seats runner --widths phone
node .claude/skills/play-check/play-check.mjs --policy default    # always take the primary button's intent
```

Options: `--steps` (most intents to submit, default 400), `--seed` (the script's choices; the host shuffles the decks itself, so two runs are not the same match), `--turns`, `--runs`, `--accesses` (how many of each to photograph, defaults 6, 3, 3), `--policy weighted|default|random`, `--build` (rebuild `/play/` first; on its own it runs the game's `scripts/fresh-builds.mjs`, which builds the engine copy and `/play/` when they are missing or older than their sources), `--a11y off` (skip the accessibility pass), `--self-test drop-snapshot` (checks the script itself: the seat that did not act loses the next snapshot the host sends it after step 3, so the run must end `snapshot_desync`), `--smoke` (below).

A run takes about two minutes with the accessibility pass (about half a minute with `--a11y off`). Run it with `run_in_background` if you have other work to do meanwhile.

## Smoke mode

```
node .claude/skills/play-check/play-check.mjs --smoke
```

One short match (`--seed 1`, 30 steps unless `--steps` says otherwise) over the host's sockets, with no browser, screenshots, or accessibility pass, in about 20 seconds. It needs the game's dependencies and built engine copy, not Chromium or a built `/play/`. It exits 1 unless the match ends `done` or `budget`, so a host that does not start, an engine that offers nothing, or a seat that falls behind fails it. It writes only `summary.json` (with `mode: "smoke"` and the engine, cards and CR tags the game pins) to `netrunner-game/test-results/play-check-smoke/`. `/sync` runs it when the game's pins change, and `status.sh --final` fails until a passing smoke run matches the game's current pins.

## What it does

1. Starts the game host on a free port with an empty match folder, the way `tests/browser/fixture.ts` does, and creates a match with `POST /matches`.
2. Opens `/play/` for each seat in Chromium. The pages only watch.
3. Plays the match over the host's WebSocket protocol, sending only intents from a seat's own `legal` list. The `weighted` policy favors the default entry, runs, installs, and plays, so a short match still shows runs and accesses. After each accepted intent it makes sure both seats hold the host's current snapshot before reading either `legal` list. The host leaves out a snapshot equal to the last one it sent that seat, so a seat may rightly get none. When one seat has its snapshot and the other has none, the script pings the other's socket: the answer comes in behind any snapshot on its way, so an answer alone means the host sent nothing. It then opens new sockets and compares what the host has now with what each seat kept: the same means nothing new (`nothingNew` in the summary counts these for each seat), different means a missed snapshot. It counts snapshots, not `logPosition`: a seat's log position leaves out passes and the other seat's private lines, so it can stay put across an intent.
4. At each checkpoint it screenshots every seat at every width, and runs axe-core on that page with the WCAG 2.2 A and AA rules (contrast, names and labels, roles, target size). axe-core is open source and needs no account; it comes from the game's `@axe-core/playwright` dev dependency.
5. Writes `index.html` (contact sheet, with an accessibility table above the pictures), `summary.json` (result, steps, `nothingNew`, page errors, `accessibility`, checkpoints), `shots/`, and `match/` (the stored match) under the out folder. The default out folder is `netrunner-game/test-results/play-check/`, which is gitignored.

`summary.json`'s `ended` is one of these, with `detail` saying where for all but `done` and `budget`:

| `ended` | Means |
|---|---|
| `done` | The match ended (`result` says who won and why) |
| `budget` | It used all `--steps` before the match ended |
| `no_legal_action` | The host offers neither seat anything. Checked on new sockets for both seats first, so this is the host's or engine's finding |
| `too_many_rejections` | The host refused more than 20 intents from its own legal lists. A host or engine finding |
| `snapshot_desync` | A seat's socket missed a snapshot: after an intent its kept snapshot was not the one the host had, its socket gave no answer in 5 s, or the host offered moves its kept snapshot did not show. The script lost track, not the host; the pictures prove nothing |
| `crash` | The script or host threw, or the host answered an intent with nothing for either seat in 15 s (`detail` has the stack) |

It exits 1 on `crash`, `snapshot_desync`, or any page error or console error.

## If it fails

- **`Cannot find package .../netrunner-engine/dist/index.js`**: the game's local engine copy is not built. Run `npm run fetch-engine && npm run build:engine` in `netrunner-game`.
- **Chromium missing**: `npx playwright install chromium` in `netrunner-game`.
- **"Accessibility pass skipped"**: the game checkout lacks `@axe-core/playwright`. Run `npm install` in `netrunner-game` (or the worktree). The rest of the run is unaffected.
- **`no_legal_action` or `too_many_rejections`**: the host offered nothing or kept refusing what it offered. That is a host or engine finding; say so with the step label from the summary.
- **`snapshot_desync`**: the script's view of a seat fell behind the host. Rerun once; if it repeats, it is a play-check bug (or the host stopped sending a seat its broadcast, a game finding). Do not use that run as proof.

The script's own tests are `play-check.test.mjs`, which plays it against a small stand-in host, offline: `node --test .claude/skills/play-check/`. The `Skill check` workflow runs them.

## Using the result

- Look at the contact sheet yourself before reporting. Open it in the browser pane, or `Read` single PNGs from `shots/`. Name what is wrong in plain words, using the plan's finding numbers where they fit.
- In a slice's PR, attach the contact sheet's key pictures (or the folder) as the slice's proof. Say which checkpoints show the slice's change.
- For before and after, run once on `master` and once on the branch with different `--out` folders, and compare the same checkpoint names.
- The accessibility table lists each failing rule once, worst first, with how many elements fail, which seats and widths showed it, and the first checkpoint. Accessibility failures do not fail the run. Compare the table with `master`'s: a UI slice leaves no new critical or serious rule in what it built, and lists any it left under "Found, not fixed" (the product UI plan's Tests).

## What it does not cover

It does not judge keyboard play: axe-core checks that controls can take focus, not that the board plays in a sensible order without a mouse. No browser test covers that yet; slices U1 and U2 of `docs/plans/product-ui.md` add keyboard tests for it. It does not click the board. The plan's played match through `/play/` by hand (both seats, in the browser pane) still checks the interaction: clicking and dragging, the primary button, and the space bar. This skill covers how every seat sees a whole match at both widths. It also does not check visibility; the visibility fuzz and the `seat-view-checker` agent do that.
