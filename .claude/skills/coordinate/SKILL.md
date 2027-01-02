---
name: coordinate
description: Brief and check the slice sessions of a plan in docs/plans/. Gives the template every brief to a fresh slice session must fill in (slice, shared pieces, done, results, proof, review, findings, scope, stop rule, who else is writing), the model and effort to start it with, and what to verify when a slice reports back. Use when a session coordinates a plan, starts a session for a slice, or checks a slice's result.
---

# /coordinate

Stage 3 (Build) and stage 4 (Prove) of the loop in [`docs/how-we-work.md`](../../../docs/how-we-work.md), seen from the session that hands out the slices. That doc holds the rules. This skill is how a coordinator passes them on, so every slice gets the same ones.

A slice session starts with only `CLAUDE.md` and your brief. No persona, memory, or earlier conversation carries over. Anything it must know that `CLAUDE.md` does not say, the brief says or links.

## After your conversation is summarized

A coordinator's conversation is summarized every 50 steps or so, and the summary can lag the last few steps: it once called a slice still running seconds after the plan recorded it done, and the slice was never archived. Before the next step, re-read your memory notes on coordinating (the standing rules and the current state), check the plan and GitHub for anything the summary calls unfinished, and finish any list below that you were partway through. Write each of Nathaniel's decisions to the notes or the plan in the turn he makes it, not later.

## Before starting a slice

1. Read only the parts of the plan you need, not the whole file: every later call re-reads what you read. `node .claude/skills/plan-status/plan-status.mjs --read <plan> --section "Where it stands" --slice <id>` prints the plan's paragraph and the slice's row with its table header; `--findings <area or slice id>` prints that area's findings rows; with no option it lists the sections and their sizes. The slice must be listed under "Slices", and every slice the plan's order puts before it must be merged.
2. If the plan lacks something the brief needs (a "Shared pieces" section for engine work, a "Done", the slice's proof), fix the plan first. That is stage 2, and Nathaniel approves it.
3. Check which slice sessions are still running (`list_sessions` with `linked: true`) and which repos they write. Two sessions never write the same repo at once. Wait, or pick a slice that writes a different repo.
4. When the session starts, set the slice's Status to `running` in the plan and rewrite "Where it stands". The coordinator edits the plan; slice sessions do not.
5. If the slice writes the cards data, name every open "Rulings update" findings row (Method `rulings`) in its brief: it brings them in before its own work. When `/sync` says that a rulings update row has waited 30 days, or will with no cards-data slice planned, ask Nathaniel whether to run the import on its own.
6. Run `python3 -I .claude/skills/sync/github_checks.py`. It lists open security alerts, failed scheduled checks, and workflows whose latest run failed, in all five repos. Tell Nathaniel about anything new, with a recommendation; it does not go into the slice's brief. Failed CI on engine or cards `master` holds the slice (the CI gate in `docs/git-hygiene.md`); the rest does not.
7. Note the weekly-limit percentage (`get_usage`, `plan`, "Weekly · all models") when the slice starts, for its row.

## Starting the session

- Start it in the turn where Nathaniel says go. The app refuses `start_session` in a turn that a background job, another session's note, or a scheduled check woke up: such a turn can only propose a card he has to click. So keep the chain in his turn: open the plan PR, wait on its CI run in the foreground (`gh run watch <id> --exit-status`, not `gh pr checks --watch`, which exits early while the run is only queued; the meta checks take seconds), merge it, then start the session. Do not wait on the plan PR with `run_in_background`. If a woken turn must start a session anyway, propose it as a card and say in one line that it needs his click.
- One fresh session per slice: `start_session` with `context: "fresh"`. Never fork for a slice, and never send a new slice to a session that ran an earlier one.
- Always pass `model` and `effort` from the "Model and effort" table under Build in `docs/how-we-work.md`. Do not rely on the session inheriting yours.
- Check the model took: `get_session` right after the start. If it did not, stop that session, start a new one with a prompt that only asks it to reply with its model and stop, switch it with `set_session_model`, then send the brief with `SendMessage`, and check `get_session` again.
- The brief follows the template below, every heading filled. Write "none" rather than leaving a heading out, so a missing item is visible.

## Brief template

```
Slice: <plan link>, slice <id>: <name>. Repo(s): <which>.
<What the slice delivers, in your own words, from its row in the plan.>

Read first: the plan's sections for this slice, and docs/how-we-work.md
whole, with the Read tool, not a shell command. Its Build, Findings, and
Prove sections apply as written.

Shared pieces: <each piece from the plan's "Shared pieces" this slice uses:
the one function, module, screen, or model that owns it, and its CR rule for
engine work>. Call these. Do not copy them. If one is missing or does not
fit, stop and say so rather than writing a local version.

Setup: you start in this session's meta worktree. For each inner repo you
write, add a worktree of it here on a claude/* branch, so the main
checkouts stay on their default branch for other sessions. From this
worktree's root:
  bash .claude/scripts/slice-setup.sh <name> <repo>...   (repo: engine, game, cards, cr)
This folder may be reused from an earlier slice. The script removes a
leftover inner worktree whose branch is merged, and stops, changing
nothing, on one that holds unmerged work: then stop and say so.

Done: the claude/* PR is merged with CI green. <If engine src/ changes: the
maintenance release and the game pin, per docs/git-hygiene.md. Report the
new tags; the coordinator moves the meta pin table in the PR that records
the slice done, so open no meta PR for the pins.> Do not edit the plan; the
coordinator records the slice there from your report.

Results: what the slice found and any fix that is ready but not merged live
in a PR body or a pushed claude/* branch, never only in local notes or the
shared notes folder, which are lost with the computer. Your final message
starts with the merged PR numbers, so the coordinator can read the result
from GitHub even if the message does not arrive, and ends with this
session's usage line: the output of
`node .claude/scripts/usage.mjs --session self`.

Temporary files: temporary storage on this computer is held in memory, so a
large file left there takes memory from every session. Once a large
download's results (a mutation report, CI logs) are written in the PR,
delete your copy. Delete only files this session made or downloaded.

Where it stands: at each natural breakpoint (a PR merged, a bug found, a
step done), write a few lines on where the slice stands into its PR
description, under "Where it stands": what is done, what is next, and the
decisions made. Open the PR as a draft at the first breakpoint if there is
none yet. A long conversation is summarized automatically, and the summary
keeps less than the PR does; the coordinator also reads it there.

Lookups: every call re-reads the whole conversation, so make fewer calls.
Batch independent lookups (reads, searches, gh queries) into one step, as
parallel tool calls in one message. Use one script (the lookup skill, one
grep or node pipeline over all the files) in place of many separate greps.
Read the parts of a long file you need (plan-status --read for a plan),
not the whole file.

Merging: bind each PR with the ccd_pr tools and turn on Auto-fix
(set_monitor auto_fix), and start `bash .claude/scripts/watch.sh pr <repo> <n>`
with run_in_background, since Auto-fix wakes you only on a failure. Squash-merge once its required
checks pass. Do not turn on auto-merge. Engine master refuses a PR that is behind it, so
rebase on origin/master first, then re-run tests/cr-citations/cr-cited-text.test.ts and
tests/cr-citations/cr-subrule-coverage.test.ts: their baselines change when other PRs
land. Do not run scripts/update-ability-fire.ts yourself: without --from it
runs the whole suite, and the push gate already rebuilds that table. A PR that regenerates a baseline needs a
"Broken on purpose:" line under Proof. The pr-body check reads the PR body
when it runs: after fixing the body, re-run the failed run or edit the body
again. Auto-fix may not bind an inner-repo PR from a meta
worktree; then the background watcher is your only wake-up. Tag a release
only after `gh api repos/<owner>/<repo>/pulls/<n>` shows the release PR
merged, on its merge commit, and only when that commit's package.json
already names the new version (the release PR bumps it): a tag is
protected and cannot be moved. If the slice changes what a seat can see, run
seat-view-checker on the engine branch before tagging, and again on the
game pin.

Waiting: end a turn that promises a next step only when something will
bring you back to it: `bash .claude/scripts/watch.sh` with
run_in_background (`pr <repo> <n>` for a PR's checks, `run <repo> <id>`
for one run, `-- <command>` for a long job), or a subagent. watch.sh exits
only when what it watches has finished, passed or failed, and its last
line says which, so it always wakes you. Auto-fix wakes you on a failure,
not on a pass. Nothing else wakes you, so a turn that ends with "I'll do X
once Y finishes" and nothing running stalls the slice. Name the job or
subagent in that turn's message, so the coordinator can check it is
running.

Heavy jobs: before a push, run what the repo's AGENTS.md lists. In the
engine that is the push gate, after the last change: from the engine
worktree, `bash ../.claude/scripts/watch.sh -- bash
../.claude/scripts/heavy.sh --label 'engine push gate' -- node
scripts/push-gate.mjs` with run_in_background. It runs the whole suite,
regenerates the CR section owners and ability fire tables, and runs the
repo checks; commit any table it regenerates. The push-gate hook refuses an
engine `git push` until the gate has passed at what it sends (a push of
only existing Markdown outside tests/ that no test or script names, or
only the release version, needs none), so
do not leave the suite to CI. CI's mutation list (one PR comment, every
shard) names every open mutant at once: answer it in one push of tests.
Run any other heavy job you need (the full fuzz, full games, the game's
suite, an engine test run that names two or more folders, `tests` or
`tests/state`) through
`bash .claude/scripts/heavy.sh -- <command>` (in the background:
`watch.sh -- bash .claude/scripts/heavy.sh -- <command>`). Only one heavy
job runs on this machine at once; heavy.sh waits for the others and says
whose job it waits on. The heavy-nudge hook refuses a heavy job run
directly, and refuses Stryker even through heavy.sh: mutation runs only
in CI.

Choices: <for an engine PR that opens or moves a choice; "none" otherwise>.
Before the push gate, run the field check from the engine worktree:
`bash ../.claude/scripts/heavy.sh --label 'field check' -- npx tsx
scripts/field-check.ts` (the engine's docs/field-check.md says how to read
it). It changes each setting of each choice the branch opens or moves and
lists each change no test catches: add a test for each one that matters to
a player, and say in the PR which you left and why. A test reads every new
prompt and option label. A log-only line's Stryker skip
comment sits on the `log(` line itself. When a PR is split into parts,
each test change of the original goes in the part whose code needs it.

Tests first: <for a change to engine rules behavior (engine src/): "Once the
bug is found and before the fix, run the test-writer agent
(.claude/agents/test-writer.md). Give it only the CR rule numbers, the card's
printed text and a plain description of what the rules require, never the
diff or the code at fault. Its test must fail on engine master; the fix makes
it pass. Show both in the PR, with the commands. From area 15 on, also run
the second-reader agent (.claude/agents/second-reader.md) before the fix:
give it the batch area-<N>, the CR rule numbers, the card titles, and the
position and moves test-writer's test plays, in words, never the outcome, the
diff or the test. Commit its batch file before writing the drivers; a
difference from test-writer's test goes to cr-checker before the fix
(Nathaniel, 2026-12-15). The code-reviewer agent still runs after." "none" for docs, plan, or card-data-only slices. The rule goes by
the change: a card-data slice that also changes engine src/ runs it
(Nathaniel, 2026-12-08)>.

Rulings updates first: <for a slice that writes netrunner-cards-data: the
open "Rulings update" findings rows, or "none open"; "none" for other
slices>. Before the slice's own work, bring each one in, the way a fix-now
row goes first: refresh the local copy of the rulings
(.claude/skills/sync/nrdb_rulings.py --if-due), run the cards repo's
scripts/import_rulings.py, and give each new or changed ruling to the
test-writer agent. Move the tests that cite a superseded ruling to the
ruling that replaced it.

Testing a ruling: before testing any official ruling, look for its rule or
mechanic in docs/cr-removed-rules.md, whatever the ruling's date. If it rests
on a row there, test what the pinned CR says instead, call the ruling
outdated in the test's title with that file's name, and add the ruling to the
row. Never test a ruling marked supersededBy; test the one that replaced it.
<"none" for a slice that tests no ruling.>

Proof: <the proof from the plan's "Tests" for this slice: a played match or
part of one, a before-and-after screenshot or recording, or a test named for
the behavior in plain words>. Name it in the PR.

Review: <"code" if the slice changes code or tests in engine src/, the game,
or a cards script; "none" for docs, plan, or card-data-only slices>. For a
code slice, commit, then run the code-reviewer agent
(.claude/agents/code-reviewer.md) before opening the PR. Give it only the
worktree, the commit range, the level (high for engine src/, medium
otherwise) and what the change is for, never your own view of the code. Do
not run /code-review yourself: it would run in your context, and you would
review your own work (Nathaniel, 2027-01-02). If the agent type is not
found, start a general-purpose agent on Opus and tell it to follow that
file. Check each finding, fix the ones that hold, and give the PR a "Review"
line: the level, what it found, and what you fixed or why not.

Found, not fixed: the PR has this section, listing each finding, where it
went, and why, per the Findings table in docs/how-we-work.md. Only a
fix-now finding gets a proposed session. A hidden-information leak is not
fix-now by itself while no one plays: file it under the area that owns its
code. A row that cites CR 10.2.2a says `seat leak`, or gives
seat-view-checker's verdict `seat-view-checker: no leak`; slice-check fails
any other.
A test with no official ruling behind it that fails on engine master gets a
second-reader case (.claude/agents/second-reader.md) before its row is
filed: give it the rules, cards, position and moves, never the expected
outcome. If the two readings differ, file it as a question with both
readings and the CR rule, not as an engine bug (Nathaniel, 2026-12-15).
If the CR itself is the problem (a case no rule covers, unclear wording, a
missing or wrong example, a typo), also list it here as "CR suggestion",
with the rule number, what is wrong, and the card that showed it.

Area first steps (CR audit areas, from area 15 on; Nathaniel, 2026-12-08):
test the area's "known tricky cards" list (from TL-rulings) first. Then
group the area's open findings by shared cause, and fix each cause once with
a guard rather than card by card. Run the gap-finder agent
(.claude/agents/gap-finder.md) once per CR section of the area, with the
area's card titles and the engine worktree, and the jinteki comparison on its
cards; judge each disagreement against the CR. Give each situation
gap-finder reports to the test-writer agent (its rules, cards, moves and
required outcome, never the code); a test that fails gets a second-reader
case (see Found, not fixed), then is a skipped test and a findings row of the
area. Say in the PR how many of its situations were real
gaps and how many it listed as already tried. File what they find before
building. <"none" for other slices.>

Out of scope: <from the plan's "Out of scope", plus anything belonging to
other slices that this one is likely to drift into>.

Stop rule: if the slice reaches a question under the plan's "Not yet
decided" (<list the ones this slice may reach, or none>), stop and grill it
with Nathaniel before building past it.

Running alongside: <other slice sessions now running and the repos they
write, or none>. Do not write those repos.
```

## While a slice runs

A slice session ends many turns before it is done, and each one sends the coordinator a note. A note that says "waiting on X" or "I'll do Y next" is not proof the session will carry on: it resumes only when a background job or subagent it started finishes, or when someone messages it.

- On each note that promises a next step, check that something will bring the session back. A claimed watcher ("watching CI") is checked, not trusted: read the session's transcript with `list_events` and find the `watch.sh` (or other `run_in_background`) command or subagent it started, with no result back yet. `get_session`'s `isRunning` can read false while a background job is still running, so don't treat it as proof either way. If nothing will wake it, message it to continue at once.
- When a session goes quiet (no note for longer than its step should take), read its transcript with `list_events` and its PRs on GitHub before asking it anything. A slice's final report has failed to arrive before; its PR body still holds the result.
- On a status question, compare each slice's PRs with the time since its last step (for example, an engine release with no game PR half an hour later). Don't explain a gap with the session's last claim.

## When a slice reports back

Its report is a claim, not proof. Check each thing it claims before accepting it, and before telling Nathaniel the slice is done:

- Its report ends with its usage line (`node .claude/scripts/usage.mjs --session self`). If it is missing, run `node .claude/scripts/usage.mjs --session <the slice's title or transcript id>` yourself. Record the line in the slice's row with the weekly-limit percentage at its start and now (`get_usage`).
- Run `node .claude/scripts/slice-check.mjs <repo>#<n>... [--tag <repo>=<tag>]` on every PR it names, and every tag it released (`--slice <id>` reads them from the plan's row once it is recorded). It reads GitHub, not the local checkouts, and prints PASS or FAIL per item: each PR merged with its required checks passed; its body passing its repo's `pr-body` workflow as the body reads today (Proof, Broken on purpose, Review, Found, not fixed); every "Found, not fixed" row that cites CR 10.2.2a marked `seat leak` or fix-now, or judged not to leak by seat-view-checker; each release tag on the default branch and containing every PR of its repo (an engine `src/` change with no tag fails); and the game's and the engine's pins on origin containing the tags. Any FAIL goes back to the session.
- Each CI run it cites concluded as it says (`gh run view <id>`). A watcher it says is running shows in `list_events` as a background command with no result yet.
- What it found and any ready fix is in a PR body or on a pushed branch, not only in its notes. A fix that exists only locally goes back to the session to push.
- The PR's Proof is the proof the brief asked for (slice-check sees only that it is filled).
- If the brief asked for a code review, the "Review" line says what it found, and no finding is left unfixed without a reason, and a `code-reviewer` agent did it, not the slice's own session.
- Each filed finding in "Found, not fixed" is where the PR says.
- A slice that added a new kind of check or bug-finding method ran it once over the whole engine, finished areas included, and filed what it found there as owned findings rows (`docs/how-we-work.md`, Sustain).
- An area's last slice cleared its known failures, deleted its `OPEN_AREAS` row in the engine's `tests/known-failures/areas.ts`, and gave every row of the area a verdict.
- The plan records it, in one meta PR that also moves the README pin table to the tags the slice reported, when it released: the slice's row says `done`, names its PRs and carries its usage line and the weekly-limit percentages; each filed finding is a row in the plan's Findings table marked `open`, and each it fixed is marked `fixed`; "Where it stands" is rewritten; any question for Nathaniel is a bullet under "Waiting on you" with a recommended answer. `node .claude/skills/plan-status/plan-status.mjs --check` passes.
- Each "CR suggestion" in the slice's PRs is a row in `docs/cr-suggestions.md`, in that same PR, or is added to the row that already covers the rule. Each "Upstream suggestion" is a row and a section in `docs/upstream-suggestions.md` the same way.
- Every open finding has an owner (`docs/how-we-work.md`, Findings), in that same PR. Recording a slice `done` leaves the open rows of its area, or of its last part, with no owner, and a new row may name none: move each to an existing slice that will fix it, with a "(moved from …)" note, or add a new slice and ask for it under "Waiting on you" with a recommended answer. When about 5 open Tooling rows have no slice, propose a tooling slice for the next area boundary. The `--check` above fails on a row with no owner.
- The slice's session is archived (`archive_session`) in the same turn as that plan PR merges, once its work is merged and nothing of it is still running.
- The slice's own temporary folder (its session's scratchpad) is deleted in that same turn (Nathaniel, 2026-12-26). Temporary storage on his computer is held in memory, and one finished slice's 4.6 GB of reports helped fill it. Check first that the folder is that slice's, that its results are in a merged PR or the plan, that no program has a file in it open, and that no git worktree in it holds uncommitted or unpushed work (remove a clean one with `git worktree remove`, without force). Ask him first if it holds anything that is saved nowhere else and might matter. Never delete the folder of a session that is not being archived.

Then give Nathaniel the proof to accept or reject, and put any fix-now finding to him. A gap in the list above goes back to the same session.

## Questions and findings between plan PRs

A question or finding that comes up while a slice runs does not get a meta PR of its own. It rides with the next plan PR: the one that records a slice or starts the next. It still reaches Nathaniel at once:

1. Write it into the plan on the coordinator's plan branch (a `Waiting on you` bullet with a recommended answer, or a Findings row), and push the branch. Open its PR now if none is open, but do not merge it for this alone.
2. Send a phone notification (`PushNotification`): the question in one line and the recommended answer.
3. Refresh the status page from that branch's worktree (`plan-status` skill, "Refresh the page"), so the page shows it before the PR merges.

If the page cannot be refreshed, merge the plan PR now rather than leave the question only in a notification.

## Lessons

Mistakes that cost a round trip once. A lesson goes here the first time. The second time it happens, it becomes a check (Sustain in `docs/how-we-work.md`) and its line moves from here to the "Became checks" table there: the mistake, the check that stops it, the PR. Lessons a slice needs are in the brief template above.

- Archiving a session with live background work is refused. Retry later.
- A slice files new rows under its own area even when that area closes with it. Give each the owner it should have.
- During a GitHub Actions outage, PR events can be lost. Once Actions recovers, re-trigger a PR with no checks: push an empty commit, or close and reopen it, asking Nathaniel before you close and reopen.
- `pull_request_target` runs on public repos need a repo Actions policy naming `pr-body.yml` and the allowed actors. A new `pr-body` in the cards or CR data repo needs one too.
- A Dependabot PR never gets a `pr-body` run on its own. To merge one Nathaniel approved, edit its body so a person's edit starts the run.
- `plan-status --check | tail -1 && git commit` commits even when the check fails. Check the exit code of the check itself.
- "Accept recommendation" may mean the Waiting-on-you item rather than the start question. When both are open, ask which.
- Before a hand-played check, build the game's engine and client: `npm start` serves the last build.
- Read a slice's row before naming it the owner of a problem. TL-commit-gate's name fit the push-gate failures, but its row covers only quick checks at commit (FX-hidden-sweep-2, 2026-12-20).
- A mutation shard running every test is no reason to cancel it: its size decides. Keep about 40 mutants a shard and do not cancel on Stryker's early estimate, which is unreliable (one said 79 hours and the shard took 76 minutes). GitHub ends a PR shard at 180 minutes (the engine's `ci.yml`), and a cancelled shard keeps no results, so a shard that times out twice means split the PR (FX-hidden-sweep-2, engine #1280 and #1285, 2026-12-22).
- Do not turn connectors off for one slice: `set_session_connector_enabled` is saved for the whole account, so it also changes the coordinator, other slices and Nathaniel's own chats, and it reaches only claude.ai connectors (GitHub, Claude Docs), not the app's own tools, the built-in browser, artifacts or plugins (TL-token-use, 2026-12-10).

## Messages to an old session

Message a slice's session only about its own slice: its CI failing, a review comment on its PR, a missing item from the list above, or a question about what it did. New work always gets a fresh session, even when the old one knows the context.
