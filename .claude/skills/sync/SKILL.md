---
name: sync
description: End-of-session sync for the Netrunner workspace. Brings all five checkouts (the meta repo and netrunner-engine, -cards-data, -comprehensive-rules-data, -game) back to their default branch matching GitHub, shipping any local work through a claude/* PR and squash-merge, and checks that pins and release tags line up. Use when Nathaniel ends the session or the day's work, says "sync", or when a session finds a repo off master/main before new work.
---

# /sync

The policy lives in `docs/git-hygiene.md` (End of session, releases, `claude/*` lifecycle). Read it first if anything below seems to disagree; the doc wins. This skill is the procedure.

## 1. Look before acting

Run `bash .claude/skills/sync/status.sh` from the workspace root (or a meta worktree; it finds the main checkout). It changes nothing but fetching. It prints, per repo: current branch, local commits ahead of or behind origin, uncommitted files, other local branches (whether their remote is gone, whether the tip is already merged, and whether a worktree holds it), open PRs, the default branch's latest CI run, and any release tag that is not on the default branch. Then the inner worktrees inside `.claude/worktrees/*` folders, the upstream clones, whether the `play-check` smoke has run on the game's current pins, what GitHub has open against the repos (security alerts, failed scheduled checks, and workflows whose latest run failed), the README pin table against the game's pins, and the pins.

- A branch in a worktree, and its open PR, belong to a running slice. Leave them alone (check `mcp__ccd_session_mgmt__list_sessions` if unsure).
- A detached meta worktree folder in `.claude/worktrees/*` that is clean, on `main`, and holds no inner worktree is the app's reuse folder: an archived session's folder that the app keeps ready for a new session, or removes itself. It is not a leftover. Leave it; the session-start check lists it as a reuse folder.
- `warning: leftover inner worktree`: a clean worktree whose tip is already on `master`, in a meta worktree folder. A later session reusing that folder finds it there. Remove it with the command shown unless a running slice owns it.
- The session-start check's `Worktree records whose folder is gone`: git still lists a worktree whose folder was deleted (a cleared scratch folder). No files are left in it. Run the `worktree prune` command it shows. If it says a detached record's commit is not on the default branch, report the commit to Nathaniel before pruning.
- `warning: the README pin table differs from the game's pins`: a plan slice released, and the coordinator's PR that records it done moves the table (git-hygiene, Releases). Leave it to that PR. If no slice is being recorded, move the table in a meta PR in this sync.
- `warning: the Comprehensive Rules have a version newer than the engine's pin`: tell Nathaniel in the report. Do not move the pin in a sync; step 3 says what comes before that.
- `warning: <repo>: ... security alert(s)`, `open issue ...: Scheduled check failed`, `the latest finished "<workflow>" run ... ended failure`, or `Dependabot's latest run for ... ended failure` (`github_checks.py`): put each in the report to Nathaniel with what it needs, after reading the run's log or the alert. A run that failed on a network or GitHub problem needs only a rerun; offer it. Do not fix a package in a sync; offer it as its own PR. `could not read ...` or `none of the last ...` means a problem may be missed: say so.
- `FAIL: ... release tag ... is not reachable`: the tag shipped a commit that is not on the default branch. The tag ruleset stops tags from moving, so report it to Nathaniel. If the tagged content is on the default branch under another commit (the same tree), list the tag in `off-branch-tags.txt` with that commit; otherwise it is a finding.

If every repo is on its default branch, level with origin, clean, with no extra branches or open `claude/*` PRs, and the pins line up, run step 6's final check and stop.

## 2. Per repo, in this order

Meta (`netrunner`, branch `main`, the workspace folder itself), then cards, CR, engine, game. Cards and engine come before the game so a pin bump can follow in the same pass.

- **Uncommitted changes:** do not commit them blind. Show the files. Commit only what this session made for a task Nathaniel asked for, after that repo's tests pass (CLAUDE.md: a test for the behavior, and the repo's suite). Anything else: ask.
- **Local commits on the default branch not on origin:** move them to a new `claude/<descriptive-name>` branch (`git switch -c claude/x`, then, from that branch, `git branch -f <base> origin/<base>`), push, and open a PR. Never push `master` or `main` directly; never force-push.
- **A pushed `claude/*` branch without a PR:** open one. Commit and PR text follow the conventions in the repo's recent history.
- **Open `claude/*` PR:** read its checks with the `ccd_pr` tools (`get_status`, after `bind_pr` if it is not bound). If a run is still pending, wait on it with `gh run watch <id> --exit-status` and `run_in_background`, not `gh pr checks --watch`, which exits early while the run is only queued. Before merging, read `gh pr checks <n> --required` once, because the `ccd_pr` status can lag GitHub. When the required checks are green (`test` and `pr-body` for engine and game, `validate` for cards, `transform-validate` for CR), squash-merge with `--match-head-commit`. The meta repo requires `public-check`, `pr-body`, `hook-check`, `plan-check`, `skill-check` and `workflow-lint`: merge once they pass. Every repo deletes the branch on merge.
- **A run stuck in "queued":** check githubstatus.com for an Actions incident. Once Actions is healthy, if `gh run cancel`/`rerun` refuse, close and reopen the PR to start a fresh run; ask Nathaniel before doing that.
- **Red CI:** stop on that repo and report the failing step. Do not merge, and per the CI gate do not start new pack or release work while engine or cards `master` is red.
- **Open PRs that are not `claude/*`** (Dependabot, others): list them; do not merge or close them in a sync.
- **After merges:** `git checkout <base> && git pull --ff-only && git fetch --prune origin`, then delete local branches whose tip is in `<base>` (`git branch -D`). Leave branches that are not merged and say why.

## 3. Pins and releases

From the status report's pins section:

- **Engine `src/` commits on `master` since the latest tag** mean a maintenance release may be due (git-hygiene "Releases" 1). Test-only, validator-only, docs, and dependency changes are not. Do not cut a release on your own: say what changed and ask. If Nathaniel says release: bump `package.json` (`npm version <x> --no-git-tag-version`) in the PR; after merge, `gh release create <tag> --target <merge sha>` with notes in the style of the previous release; then bump `netrunner-game/data/engine-pin.json` (run `npm run fetch-engine`, `npm install`, `npm run build:engine`, `npm run fetch-data`, then the game's CI steps), and update the pin table in the meta `README.md`. No other doc restates the current versions; if `status.sh` reports one that does, fix that doc to link the pin table instead.
- **Game pins behind the latest engine or cards tag**, or **engine pins behind the latest cards or CR tag:** report it. Bump only when a release in this session intended it.
- **Before the CR pin moves to a new version**, someone reads the changelog of every version after the pinned one (`data/changelogs/<version>.yaml` in the CR's source repository), entry by entry. A removed rule leaves no text behind to disagree with, so the changelog is the only place it shows. Offer Nathaniel a session for it. For each entry, check:
  - our recorded decisions (the CR audit plan's "Decisions for a human" and slice answers, and its `findings.md`), for any that rest on the old rule;
  - the rulings older than that version that our engine tests, passing or skipped, and second-reader cases rest on. From the engine folder, `node scripts/ruling-checks.mjs changelog <version.yaml>` lists the rulings we checked that rest on a rule the changelog names, the gaps it may have filled, and the rulings we follow against the CR (`followed`), which it may have settled. Only Nathaniel decides that a ruling is `followed`. It misses a removal the changelog describes without a reference, so it does not replace reading each entry. Check each listed ruling again and save it with `node scripts/ruling-checks.mjs add`;
  - the rows in `docs/cr-suggestions.md`, and mark what the new version fixed.
  Then add what the new version removed or reversed to `docs/cr-removed-rules.md`, and update the version it says it covers.
  Bring him each conflict with both sides and a recommendation, and name in the pin PR what was read and what it changed.
- Never move a pin to `master`; pins name release tags.
- **The game's pins changed** (this sync pulled a pin bump into `netrunner-game`, or the report says the smoke is due): in the game, `npm run fetch-engine`, `npm install`, `npm run build:engine`, then from the workspace root run `node .claude/skills/play-check/play-check.mjs --smoke` (about 20 seconds). It plays 30 steps of a match on the new pins and fails unless the match keeps going. A failure is a finding for Nathaniel: say where it stopped (the `detail` in its `summary.json`); do not move the pin back.

## 4. Upstream reference clones

The status report's upstream section (`upstream_report.py`) says what the clones under `../upstream` (beside the workspace folder) would bring in and whether it touches our work: jinteki card definitions or card tests for cards in our catalog, jinteki core rules files, how far the cards repo's NSG catalog pin is behind and which catalog files differ, and NetrunnerDB deck legality or format files. It compares each clone with what was fetched, so read it before pulling.

- Report what it flags to Nathaniel as findings ("Found, not fixed" in `docs/how-we-work.md`): which of our cards to check against the engine, and whether the catalog pin should move. Do not fix them or move a pin in a sync; offer a separate session for a card check.
- Then pull the clones: `for d in ../upstream/*/; do git -C "$d" pull --ff-only -q; done`. They are read-only references, so there is nothing to ship. If a pull is not a fast-forward, report it and leave that clone alone.
- Then refresh the local copy of netrunnerdb.com's rulings, beside the clones in `../upstream/netrunnerdb-rulings`: `python3 -I .claude/skills/sync/nrdb_rulings.py --if-due`. It fetches the one rulings page only when the copy is more than 7 days old or a card set has been released since the last fetch, and says it is fresh otherwise. The status report's upstream section shows its age, and `--final` fails while it is due.
  - It prints what changed since the last copy: new rulings, changed answers, new verified marks, and rulings gone. For each it gives the card, the cards-pin ruling it matches (`card#n`), the engine tests built on that ruling, and the CR rules the card's abilities model.
  - Report the changes to Nathaniel as one findings row (Method `rulings`) that starts "Rulings update, YYYY-MM-DD:" with the day it is filed, and names the cards and the engine tests built on them. The changes the weekly `Rulings behind` issue lists go in the same row. If an open rulings update row already names a change, add only what is new to that row, and keep its date. Paraphrase: the copy is local only, and its text never goes into a repo, a PR, an artifact or the status page.
  - The row's owner (its Area cell) is the next planned slice that writes the cards data. That slice runs the import step and tests the changed rulings before its own work, as the [`coordinate` brief](../coordinate/SKILL.md) says. If no such slice is planned, the owner is the CR audit area of the first changed card's rule.
  - Look at every open rulings update row on each sync, not only on one that found a change. If one was filed 30 days ago or more, or no slice that writes the cards data is due to start within 30 days of its filing, say so in the report: the coordinator then asks Nathaniel whether to run the import on its own.
  - If it stops because the site refuses the fetch, robots.txt disallows it, or the page no longer parses (fewer than 90% of the copy's rulings, verified marks or answers, or more questions with no answer than the copy had), report that to Nathaniel and leave the copy as it is.
  - It also writes the flag list `.claude/skills/lookup/pin-rulings-flags.json` (card ids, pin ruling numbers and kinds of change, no ruling text), which `lookup --rulings` reads on a computer without the copy. When the cards pin moves and the copy is not due, it matches the copy against the new pin without fetching. A "Flag list changed" line means the list moved: ship it through the meta PR of step 4 like any other meta change. "Flag list unchanged" needs nothing.

## 5. Plan status page

After the meta repo is level with origin, refresh Nathaniel's pinned plan status page from the plans on `main`, as the [`plan-status` skill](../plan-status/SKILL.md) says under "Refresh the page". Its address is in `notes.md`. If the page can't be updated (no `notes.md` entry, or the artifact tools refuse), say so in the report and go on.

## 6. Finish

Run `bash .claude/skills/sync/status.sh --final`. It repeats the report and exits 1 unless everything outside running slices is level: each main checkout on its default branch (`main` for meta, `master` for the four), level with origin, and clean; no local branch and no open `claude/*` PR without a worktree; no release tag off its default branch; the upstream clones pulled; and a passing `play-check` smoke run on the game's current pins. It lists each problem as `NOT LEVEL:` or `FAIL:`.

- Exit 0: report per repo in a few lines: what merged (PR links), what was released, anything left and why, and whether the plan status page was refreshed.
- Exit 1: fix what it names and run it again. If something has to stay (it needs Nathaniel, or another session owns it), the report's first line is **Sync not finished**, followed by each `NOT LEVEL` and `FAIL` line and why it stays. Never report a sync as done while `--final` fails.
