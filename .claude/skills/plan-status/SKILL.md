---
name: plan-status
description: Show where the roadmap and every plan in docs/plans stand, check that they follow the plan format, and refresh Nathaniel's pinned plan status page. Use when he asks where things stand, what is done or next, or what is waiting on him; when a session edits a plan (run the check); and in /sync, which refreshes the page.
---

# /plan-status

The plan format is in [`docs/how-we-work.md`](../../../docs/how-we-work.md) under Plan. `plan-status.mjs` is its one reader: the `Plan check` CI, the visual in chat and the status page all come from it, so they always agree with the plans.

It also reads [`docs/roadmap.md`](../../../docs/roadmap.md), the one overall plan. The roadmap has no slices. Its "Order of work" is a numbered list of plans, the path to version 1: each step links the plan it runs (`plans/<slug>.md`, or `plans/done/<slug>.md` once finished), or links none while that plan is not written. The check requires the roadmap's "Where it stands" (first), "Waiting on you" (second), "Order of work", "Decisions" (a table with a dated Date column) and "Not yet decided". The first step not done is the current one.

## Check a plan

```bash
node .claude/skills/plan-status/plan-status.mjs --check
```

Run it after editing the roadmap or any plan in `docs/plans/`. The meta repo's `Plan check` workflow runs it, and its tests (`plan-status.test.mjs`), on every PR.

Besides the format, it fails on an open finding with no owner: a row whose Area cell is not an area or cut with a slice to do, next or running, or the id of such a slice (the rule is in `docs/how-we-work.md`, Findings). A findings table with no Area column belongs to its plan, which owns its rows while it has a slice still to run. It also reads the two lists of suggestions for projects that are not ours, `docs/upstream-suggestions.md` and `docs/cr-suggestions.md`, which the page draws as "Suggestions to review", and fails on a row whose Decision or Status it does not know. It also fails on table rows a line of text has cut off from their header, which it would otherwise skip without a word, and on a findings row with more or fewer cells than its header. Every findings table has a Method column, and every row a Method from `METHODS` in the script (`unknown` allowed); a `fixed` row names its PR (`#N`) or its test file in its Finding cell, except the rows on `FIXED_BEFORE_CHECK`, which predate that check.

```
node .claude/skills/plan-status/plan-status.mjs --fill-method
```

Adds a Method column after Source to each findings table that has none, and fills each empty Method cell from its row's Source (`methodFromSource`: the method the Source names first, else `unknown`). It changes no other cell. Run it after a findings PR that left Method cells empty, and check the rows it set.

## Read part of a plan

```bash
node .claude/skills/plan-status/plan-status.mjs --read cr-audit-standardization-program --section "Where it stands" --slice TL-token-use --findings 15
```

Prints only those parts, in the order asked, each option repeatable: a `## ` section by its heading, a slice's row with its table's header and `### ` group, and the findings rows (the plan's `## Findings` and its `findings.md`) whose Area cell names that area, cut or slice id (area `5` includes 5a–5d; a row moved on counts under its new area). With no option it lists the sections and their sizes. A coordinator reads a plan this way rather than whole, because every later call re-reads what was read.

## Where things stand, in chat

1. Run `node .claude/skills/plan-status/plan-status.mjs` from the workspace root. It prints `{ roadmap, plans, knownFailures, findingsByWeek, findingsByMethod, suggestions }`: the roadmap's status, paragraph, questions and path to version 1, then each plan's status, its "Where it stands" paragraph, its slices with their status and PRs, what is waiting on Nathaniel, the findings counts and `findings.doneAreaOpen` (open findings left in an area whose slice is done), the engine's known failures by area, open against fixed findings at the end of each week with the findings filed and fixed during it, and the findings by method. `--report` prints the last four as text.
2. Draw it with `show_widget`: the path to version 1 first, one box per step with the current one marked, then a card per plan (active first, then paused, not started, done) with its status and paragraph, then a row of pills per slice group in plan order. Pills are colored by status: done teal, running amber, next outlined, to do gray. Put anything waiting on him at the top, each with its recommended answer.
3. Under it, a few lines of prose: what is next, and what needs his answer.

When asked about the CR audit's progress, also draw the known failures by area (one bar per area, in run order, split by list) the findings by week (open against fixed, one bar per week), the findings filed and fixed each week in finished and in open areas, and the findings by method, and name any open finding left in a finished area.

### Where the numbers come from

- **Known failures** are read from `tests/generated/known-failures-by-area.json` in the `netrunner-engine` checkout inside the workspace (`--engine DIR` for another), which the engine's known-failures check keeps current. That checkout is on master, which `/sync` keeps level with GitHub. It is not the engine tag the README pin table names: the lists change on master with each area's PR, and a release comes later. A tag naming an area whose slice is done, or no slice under "Areas, in run order", is listed under `knownFailures.problems`: the engine's open areas (`tests/known-failures/areas.ts`) have fallen behind the plan.
- **Findings by week** come from the git history of each plan and its `findings.md`: the last commit of each week (Monday to Sunday, UTC), read with the same parser, and the working tree for this week. Before 2026-11-22 (meta #366) findings had no Status column, so the history starts that week. Each week after the first also has `filedFinished`, `filedOpen`, `fixedFinished` and `fixedOpen`: the findings filed and fixed since the week before (a row followed by `findingKey`, the start of its text), split by whether the area it is about (its first "(moved from …)" note, else its group) was finished when the week began. A finding about no area counts as open. The first week's are null.
- **Findings by method** count each plan's open, fixed and dropped rows by their Method cell. Open and fixed are real bugs.

Say what the plans say. If a plan looks out of date (a merged PR whose slice still says `running`), say so and offer to fix the plan instead of drawing over it.

## Refresh the page

The page is an artifact made from the Data type. The steps below name actions, not tools: use the artifact tools this session has for uploading a file, reading and writing database documents, and deleting an upload. Its address is in `notes.md` (local, not in git) under "Plan status page". Its page is [`page.html`](page.html), stored in the artifact as `files/index.html`. Its ten datasets (`plans`, `slices`, `waiting`, `findings`, `path`, `weeks`, `methods`, `known`, `leftovers`, `suggestions`) all read one uploaded file, `plan-status.json`. The roadmap's questions are rows of `waiting` with `plan: "roadmap"`. Refresh it with the engine checkout level with master too, so `known` is current. The file's `knownProblems` (an engine tag naming a done or missing area) is not drawn: when it is not empty, say so in the refresh line.

From the meta checkout on `main`, after it is level with origin. A coordinator with a question for Nathaniel that waits for its plan PR refreshes from that PR's branch instead, so he sees the question at once ([coordinate skill](../coordinate/SKILL.md), "Questions and findings between plan PRs"):

1. `node .claude/skills/plan-status/plan-status.mjs --out <scratchpad>/plan-status` writes `plan-status.json`.
2. Upload that file to the page as an asset. Note its new address, `/_blob/<id>`.
3. Read each of the database documents `datasets/plans`, `datasets/slices`, `datasets/waiting`, `datasets/findings`, `datasets/path`, `datasets/weeks`, `datasets/methods`, `datasets/known`, `datasets/leftovers`, `datasets/suggestions` for its `version` and old `source.url`. Then write all ten in one call, each an `update` (it merges; a `set` replaces the whole document and empties the page) pinned to the version you read: `{"source": {"url": "/_blob/<new id>"}, "updated": {"at": "<now, ISO>", "by": "Claude, plan-status script"}}`. A dataset the page names that does not exist yet is a `set` of the full record in that call: `{"title": …, "description": …, "schedule": …, "staleAfterHours": 96, "source": {"kind": "file", "format": "json", "name": "plan-status.json", "url": "/_blob/<new id>"}, "updated": …}`, with `schedule` copied from another dataset. Without `kind` and `format` it does not load.
4. If `page.html` changed since the last refresh, also `set` `files/index.html` to `{"text": <page.html>}` in that call, pinned to its version.
5. Delete the old upload, by its old id, once no dataset names it.
6. Read `data/users/me/check` (and `runs`, if it exists). If the tool refuses `me`, it names the user id to use instead. `passed` means the page drew without errors. `checking` that stays put means nobody has it open, which is fine.

Report the refresh in one line. Never put anything in the page that the public meta repo would not hold: it shows the plans as they are on `main`, or on a pushed plan PR branch.
