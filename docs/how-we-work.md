# How we work

This project has one maintainer, who is not a software engineer, and coding agents do the engineering. The maintainer owns the goals, the decisions, and whether a result is accepted. The agents own the code, the tests, and the reviews. This page describes how the two divide each piece of work. Releases, branches, and the end-of-session sync are in [`git-hygiene.md`](git-hygiene.md). What to build next is in the [roadmap](roadmap.md).

## Why this page exists

Three engine programs in a row were cleanup of work that came before them. Cards were first built one at a time, often each with its own copy of a procedure. The [fidelity program](plans/done/full-cr-fidelity-program.md) then standardized timing, the [standardization program](plans/done/engine-standardization-program.md) standardized continuous effects, and the [CR audit program](plans/cr-audit-standardization-program.md) standardizes how cards move between zones. The CR audit's own "Why" section says the copies skip parts of the CR.

Agents take the shortest path that passes the tests. They do not stop to ask whether three cards should share one procedure unless the plan makes them. So the loop below adds steps before building (decide, and name the shared pieces) and after it (prove the result in a way the maintainer can see, and turn corrections into checks).

## The loop

Each piece of work goes through five stages: decide, plan, build, prove, sustain. Small fixes can skip the first two. A new plan in `docs/plans/` cannot.

| Stage | What happens | The maintainer | The agents | Done when |
|---|---|---|---|---|
| 1. Decide | Claude interviews the maintainer with the [`grill` skill](../.claude/skills/grill/SKILL.md) until no open question is left unasked | Answers each question, usually by accepting the recommended answer | Look up facts (CR text, cards, current code) before asking, and recommend an answer to every question | The plan's "Decisions for a human" is filled in, and "Not yet decided" holds only what was knowingly put off |
| 2. Plan | The plan names its slices and the shared pieces they build on | Approves the plan by what it promises, not how it is built | Write the plan in the format below. For engine work, name each shared procedure and the CR rule it follows before any card uses it | The maintainer approves the plan |
| 3. Build | One slice per session, with tests, `test-writer` (and from area 15 on `second-reader`) before a rules fix, `cr-checker` for rules changes, `code-reviewer` for code changes, and a PR | Nothing, unless a session stops on a decision | Follow [`CLAUDE.md`](../CLAUDE.md) and [`git-hygiene.md`](git-hygiene.md) | The PR is merged and CI passes |
| 4. Prove | The slice is shown working in a way the maintainer can check without reading code | Looks, plays, and accepts or rejects | Show a played match, a screenshot, the verification table, or a test whose name says the behavior in plain words | The maintainer accepts it |
| 5. Sustain | A mistake that happens twice becomes a check that fails | Says so when correcting the same thing twice | Fix the mistake, then add a test, hook, or lint that fails on it | The check is merged, and the prose rule it replaces is deleted |

### 1. Decide

Grilling works through a plan as a tree of decisions, one round at a time. Each round asks only the questions whose prerequisites are settled. Each question carries a recommended answer, and "yes" accepts it. Facts are the agents' job: a question about what the CR says, what a card does, or what the code does now is looked up, not asked. Decisions are the maintainer's.

An open question that a subagent can settle alone (a CR reading, a code search, a measurement) is settled before the maintainer is asked anything. Only product, scope, and priority calls reach the maintainer.

### 2. Plan

A plan in `docs/plans/` has these sections, in this order. Leave out a section that has nothing in it, except "Where it stands", "Waiting on you" and "Done".

| Section | Holds |
|---|---|
| Where it stands | First, a line `**Status:** <status>. Updated YYYY-MM-DD.`, where the status is `not started`, `active`, `paused` or `done`. Then one short paragraph (120 words at most): what is running, what is next, and what it waits for. Rewrite it each time; do not add to it. History is in the git log and the PRs |
| Waiting on you | The questions the maintainer can answer now, one bullet each: the question in bold, what it is about, `Recommended: <answer>.`, and the slice it blocks. "Nothing." when there are none. Once answered, the answer goes to "Decisions for a human" and the bullet is deleted |
| Why | The problem and what it serves |
| Shared pieces | For engine work: each procedure the slices share, the one function that owns it, and the CR rule it follows. For product work: each screen or model the slices share. Slices call these; they do not copy them |
| Slices | Each unit of work, sized for one session, and the order they run in. One or more tables, grouped under `###` headings if there are many, each with a `Status` column (`done`, `running`, `next`, `to do`, `dropped`) and a `PR` column. A done slice names its PRs; what it found goes in its PR and the Findings table, not in the plan |
| Findings | What the slices found and did not fix, one row each, with a `Status` column (`open`, `fixed`, `dropped`). A plan with many keeps them in `docs/plans/<plan>/findings.md` instead; the [CR audit's](plans/cr-audit-standardization-program/findings.md) is the model |
| Decisions for a human | Each decision made, its date, and the reason, with CR citations where they apply |
| Not yet decided | Questions known to be open but not yet sharp enough to answer, and which slice they block. A slice that reaches one stops and grills it. A decided one is deleted here, not crossed out |
| Tests | What each slice must test, and the proof the maintainer will see |
| Out of scope | What this plan will not do, so a session does not drift into it |
| Done | What is true when the plan is finished. Then the plan, and its folder if it has one, moves to `docs/plans/done/` |

The [`plan-status` script](../.claude/skills/plan-status/plan-status.mjs) reads these sections. It also reads the [roadmap](roadmap.md), the one overall plan, whose "Order of work" lists these plans as the path to version 1. The meta repo's `Plan check` fails a PR whose plan breaks the format, so a plan can't drift back into a diary. The same script draws the maintainer's view of where every plan stands: the progress visual in chat, and the pinned status page that `/sync` refreshes. A plan that gets too long for one read can move finished slices' results to `docs/plans/<plan>/results.md`.

### 3. Build

Unchanged from today: one fresh session per slice, a test for the behavior in the repo that owns it, `cr-checker` before an engine rules commit, and a `claude/*` PR. The rules are in [`CLAUDE.md`](../CLAUDE.md).

A change to engine rules behavior (engine `src/`) gets its test from the [`test-writer` agent](../.claude/agents/test-writer.md), after the bug is found and before the fix. The session gives it only the CR rule numbers, the card's printed text and a plain description of what the rules require, never the diff or the code at fault. It writes test files only, sets the game up by legal moves, fires the real event, checks what a player can see (credits, zones, a seat's view), and names the CR rule. The test must fail on the current engine; the fix makes it pass, and the PR shows both. A test-quality audit (2026-12-07) found tests that could not fail, because they were written from the diff they checked. The rule goes by the change, not the slice: a card-data slice that also changes engine rules uses it for that change, and a change only to card data, docs or plans does not (Nathaniel, 2026-12-08).

From area 15 on, a CR audit area's evidence step also runs the [`gap-finder` agent](../.claude/agents/gap-finder.md) once per CR section of the area (Nathaniel, 2026-12-08). It is read-only. It returns legal situations in that section that no test tries: simultaneous triggers, a card blanked while its ability waits or resolves, a card moved while its ability resolves, and moves the engine should refuse. Each comes with its CR rule, the printed cards, the legal moves that reach it, and the searches that show no test tries it. It states each situation in rules and cards only, so `test-writer` writes its test from that alone. A test that fails becomes a skipped test and a findings row of the area, filed before the area builds. Tests written for a card's ordinary use pass while the same rule breaks when two things happen at once; this step looks there on purpose. Its one pass over the areas finished before 15 runs in TL-rulings.

From area 15 on, a change to engine rules behavior also runs the [`second-reader` agent](../.claude/agents/second-reader.md), beside `test-writer` and before the fix (Nathaniel, 2026-12-15). It is the second reader (CR audit tool 1.16) as an agent, pinned to a model other than the one that writes engine fixes. The session gives it the CR rule numbers, the card titles, and the position and moves that `test-writer`'s test plays, in words, but never the outcome, the diff or the test. It writes what the rules say should happen as cases in the area's batch, `tests/second-reader/area-<N>.json`, and the session commits that file before writing the drivers that run the engine on those positions (the engine's `tests/second-reader/README.md`, "Adding a batch"). Where the second reader and `test-writer`'s test disagree, `cr-checker` decides before the fix is written, so a rule the session, `test-writer` and `cr-checker` all read the same wrong way can still show up. The second reader's batches until now (P1-o, P1-o2) ran as whole sessions on Fable after the fixes; as an agent it runs on each fix.

A test with no official ruling behind it that fails on engine master, in any slice (an area's `gap-finder` situations, a tooling slice's tests), gets a `second-reader` case before its findings row is filed. The session gives it the rules, cards, position and moves, never the expected outcome. If the two readings agree, the row is filed as usual. If they differ, it is filed as a question, with both readings and the CR rule, not as an engine bug (Nathaniel, 2026-12-15).

A slice that changes code also runs the [`code-reviewer` agent](../.claude/agents/code-reviewer.md) on its committed diff before opening the PR, after `test-writer` where it ran (Nathaniel, 2027-01-02). The session that wrote the code often wrote its tests too, so a misreading can pass both. Called directly, `/code-review` runs inside the session that calls it, so the writer would review its own work. Called from an agent, it runs in the session's own folder and cannot see a change in an inner repo. So the agent has its own review steps and a context of its own. It gets the repo, the commit range, the level and what the change is for, never the session's own view of the code. It only reads. The session checks each finding, fixes the ones that hold, and the PR says what the review found and what was fixed.

A session that coordinates a plan starts each slice with the [`coordinate` skill](../.claude/skills/coordinate/SKILL.md). It gives the brief every slice session gets and what to check when the slice reports back.

#### Results live on GitHub

A slice's results, what it found, and any fix that is ready but not merged live in a PR body or a pushed `claude/*` branch, never only in local notes or the shared notes folder. On 2026-12-02 ready fixes kept only in local notes were lost in a computer move, and one slice's final report never reached the coordinator; a PR body survives both.

A slice's report is a claim. The coordinator checks each part before accepting it: every PR's state and required checks, every CI run it cites, and every background watcher it says is running (in the session's transcript, `list_events`). One slice said it was watching CI with no watcher running, so it never woke. When a session goes quiet, the coordinator reads its transcript and its PRs rather than waiting. The [`coordinate` skill](../.claude/skills/coordinate/SKILL.md) says how.

#### Model and effort

A session started by another session gets the same model and effort as the one that started it, unless the starter picks lower. It can never pick higher. So a coordinator runs at the highest level any of its slices needs, and picks lower from this table when it starts each slice.

| Work | Model | Effort |
|---|---|---|
| Coordinating a plan, grilling, engine rules slices, CR audit areas | Opus | high |
| Game and UI slices, card data, plans and other docs | Opus | high |
| `/sync`, the monthly health check, read-only searches and counts | Sonnet | medium |

The Sonnet row is for speed, not cost: that work is mechanical and finishes sooner on a faster model.

- A forked session always keeps the starter's model and effort. Only a fresh session can be started lower.
- A cloud session uses its cloud environment's settings, not this table.
- A subagent does not follow its session's effort. Its model and effort come from its definition in `.claude/agents/`, so set both there when they matter. `cr-checker`, `seat-view-checker`, `test-writer`, `gap-finder` and `code-reviewer` pin Opus at high. `second-reader` pins Fable at high, because its point is a model other than the one that writes the fix.

**Usage budget** (Nathaniel, 2026-12-08). Start a big slice early in the plan's week, and near the weekly limit start only plan or cleanup work. Heavy runs (mutation, the full fuzz, the 1,800-game run) go to CI rather than this machine: one local mutation run took about 7 hours. Measured afterwards, that slice was about 6.5% of the week; most of the week went to slices re-reading long conversations, which TL-token-use addresses.

**Push gate** (TL-ci-rounds, 2026-12-19). Engine PRs #1258 to #1273 failed CI 2 to 6 times each, about an hour a run. Half the failures were things a full local run catches (a stale generated table, a test that broke a repo check); the other half were mutation survivors, reported one shard and one push at a time. So an engine push waits for the engine's push gate (`scripts/push-gate.mjs`, run through `heavy.sh`): the whole suite, the generated tables (it rewrites a stale one and names it, to be committed; engine #1287) and the repo checks, passed at the tree it sends. The `push-gate` hook refuses the push until then, except a push of only existing Markdown outside `tests/` that no test or script names, or only the release version. A rebase brings in others' changes, so it needs a new run. In CI the mutation shards start with the test shards, a push of tests alone leaves the last push's shards to finish, and one PR comment lists every shard's open mutants, so a slice answers them in one round.

**Token use** (TL-token-use, 2026-12-10). Every call re-reads the whole conversation, so a long session costs more per call: in the week to 2026-12-10, cache reads were 73% of the weighted tokens, and a median slice made 436 calls at about 221,000 tokens of context each. So the workspace setting `autoCompactWindow` in `.claude/settings.json` has a session summarize its conversation at about 167,000 tokens (measured 2026-12-22; the setting is the window, and the summary comes before it is full) rather than about 368,000; a slice writes where it stands into its PR at each breakpoint, so the summary loses less; a slice batches its lookups; and a coordinator reads only the parts of a plan it needs (`plan-status --read`). [`usage.mjs`](../.claude/scripts/usage.mjs) prints calls, weighted tokens, cost per call and average context per session from the local transcripts, and each slice's final report ends with its own line from it.

#### Findings

A finding is anything a session notices that its slice did not set out to change: a bug, a gap against the CR, a stale doc, a check that should exist. The slice's PR does not fix it, so each PR still does only what its slice promised. Each finding goes to exactly one of these:

| Where it goes | When | What the session does |
|---|---|---|
| Fix now, in a session of its own | One of two: (1) it skews the checks the work relies on: a bug that most games or many tests meet, so the test games, baselines or comparison tests record wrong results or hide other bugs (a shared run, timing or legal-move procedure, or a crash), or it leaves a game stuck; (2) once players use a build (Phase 6 on), a seat can see information it should not (CR 1.21, 10.2.2a), or a card marked supported plays wrong in normal use. Before Phase 6 no one plays, so a hidden-information leak or a single card that plays wrong is filed under the area that owns its code, however bad it is. A leak's row says `seat leak` | Proposes a new session for the fix. This is the only kind of finding the maintainer is asked about, because it starts work |
| Filed | Anything else worth doing | Rules gaps go in the [CR audit findings table](plans/cr-audit-standardization-program/findings.md) under their area, with the source, method and CR number, as `open`. Other findings go in the Findings table of the plan that owns that area, or on the [roadmap](roadmap.md) if no plan does |
| Dropped | Not worth doing, or already covered | Nothing beyond the PR line below |

Every open finding names what will fix it (Nathaniel, 2026-12-05). Its Area cell is one of:

- an area or cut with a slice still to run (`to do`, `next` or `running`), such as `11 Turn structure` or `Cut B (cleanup)`. An area cut into parts (5a–5d) counts while any part does;
- the id of such a slice, such as `TL-leftovers-2` for a tooling row or `LOG-remove`;
- in a plan whose findings table has no Area column, such as [product UI](plans/product-ui.md), the plan itself, while it has a slice still to run. A finding another plan will fix moves to that plan's table, or to the [roadmap](roadmap.md) if no plan does.

Open findings in a finished area are never left there (Nathaniel, 2026-12-05): the coordinator moves each to a slice that will fix it, or, when several pile up, proposes a small rework slice for that area (such as `4-rework`) as a "Waiting on you" question. A row that moves keeps a "(moved from …)" note naming where it was, such as `11 Turn structure (moved from area 5)`. `Tooling`, a finished area, or a label that names no slice owns nothing. When the coordinator records a slice, any open finding left with no owner is moved in the same plan PR: to an existing slice, or to a new slice that goes to the maintainer under "Waiting on you" with a recommended answer. Once about 5 open Tooling rows have no slice, a tooling slice is proposed at the next area boundary, as TL-leftovers was before area 14. The `Plan check` (`plan-status --check`) fails on an open row with no owner.

Every findings row fills the Method column: how the finding was found, one of `fuzz`, `mutation`, `test-writer`, `sweep`, `cr-checker`, `seat-view-checker`, `code-review`, `gap-finder`, `rulings`, `jinteki`, `second reader`, `playouts`, `invariants`, `check` (another automated check), `test audit`, or `by hand` (TL-convergence-chart, 2026-12-14). `unknown` is only for rows filed before the column, whose Source names just a slice or a PR. A row marked `fixed` names the PR that fixed it ("Fixed in engine #1146", a PR whose Proof names the test) or its test file. The `Plan check` fails a row with no Method, and a fixed row that names neither. The [plan status page](../.claude/skills/plan-status/SKILL.md) counts findings and real bugs (open and fixed, not dropped) by method.

Every PR lists its findings in a "Found, not fixed" section: each one, where it went, and why. Each repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`) has this heading, next to "Proof" and "Review". The engine's dead code sweep ([engine #937](https://github.com/nhoople/netrunner-engine/pull/937)) is the model. Its "Kept on purpose" table found four supported currents with no effect in play, which went to a fix-now session.

A problem in the Comprehensive Rules themselves, rather than in our work, goes in the [CR suggestions list](cr-suggestions.md): a case no rule covers, wording that can be read two ways, a missing or wrong example, a typo. A slice names it in "Found, not fixed" as `CR suggestion`, with the rule number, and the coordinator adds the row in the plan PR that records the slice. A session working in the meta repo adds the row itself. It needs no owner, and it does not replace the findings row or question for how our engine should act meanwhile. Nothing goes to the CR's own repository without the maintainer's yes.

A problem in another project that is not ours, such as netrunnerdb.com's rulings, the card catalog or jinteki.net, goes in [suggestions for other projects](upstream-suggestions.md) the same way, named `Upstream suggestion` in "Found, not fixed". The maintainer reviews that page and decides what to send.

Why so few findings get fixed right away: fixing one copy of a procedure turns up the copies next to it, so fixing each finding as it appears does not converge. Each early fix also costs a release and pins, jumps the queue, and is often rewritten when its area lands. Until players use a build, a wrong card harms no one, and a leak shows no one anything, so only a bug that misleads the checks, or leaves a game stuck, is worth that cost (narrowed 2026-11-21, and again 2026-12-24 to leave out leaks). The CR audit's per-area recipe replaces all the copies with one shared helper. When an area lands, compare how many of its findings were filed with how many were fixed. The filed rate should drop afterward. The plan status page draws this each week: the findings filed and fixed, split by whether their area was already finished.

### 4. Prove

"The tests pass" is the agents' bar. The maintainer's bar is seeing it work. Every slice ends with one of these, named in its PR:

- A match, or the part of one that the slice changed, played through `/play/` or the verification table.
- A screenshot or short recording, before and after.
- A test whose name states the behavior in plain words, such as "the Runner cannot tell a rez cost from whether the game pauses".

### 5. Sustain

A rule written in [`CLAUDE.md`](../CLAUDE.md) works only if the agent reads it and obeys. A check works every time. When the same correction happens twice, the agent fixes the mistake and then makes it fail automatically, in this order of preference:

1. Change the structure so the mistake cannot be written. For example, one shared function, with the old copies deleted.
2. A type, lint, or test that fails and names the right thing to use. [`tests/effects/effect-ir-names.test.ts`](https://github.com/nhoople/netrunner-engine/blob/master/tests/effects/effect-ir-names.test.ts) in the engine is the model.
3. A hook in `.claude/hooks/` that reminds a session at the moment it goes wrong, like `lsp-nudge` and `wait-nudge`.
4. Text in `CLAUDE.md`, only for judgment calls nothing can check.

When a check replaces a rule in `CLAUDE.md`, delete the rule. `CLAUDE.md` should get shorter over time.

A slice that adds a new kind of check or a new way to find bugs runs it once over the whole engine before it is done, finished areas included. Each thing it finds in a finished area becomes a findings row with an owner, as for any other finding. A check that only looks at new changes, such as a per-PR check or an agent used before a fix, still gets one such run when a whole-engine form of it exists. The wrong-side invariant, the test-helper guards and the blanked-test rewrite already did this. TL-test-speed's whole-engine mutation baseline does it for mutation testing (Nathaniel, 2026-12-08).

A mistake seen once is written down where the next session will read it: a coordinator lesson in the Lessons section of the [coordinate skill](../.claude/skills/coordinate/SKILL.md), which every brief draws on, never only in a session's private notes. When it happens again, it becomes a check and its line moves to the "Became checks" table below.

#### Became checks

Each mistake here happened more than once and is now caught by a check rather than a written rule. "General lesson" says it for any project. "Reusable" is yes when another repository could use the check nearly as it is, and no when it is about Netrunner (the cards, the CR, this workspace's layout).

| The mistake | The check that stops it | PR | General lesson | Reusable |
|---|---|---|---|---|
| A local path, an email address or a secret went into the public meta repo | `public-check` hook before a commit or push, and the `Public check` workflow | meta #297, #377 | A public repository needs a check that blocks private details before they leave the machine, not a reminder | yes |
| Sessions searched for TypeScript symbols with grep instead of the language server | `lsp-nudge` hook | meta #264 | When a better tool exists, remind the agent at the moment it reaches for the worse one | yes |
| Sessions waited for CI with `sleep` loops in the foreground | `wait-nudge` hook | meta #265 | An agent that waits by sleeping holds its turn; point it to a tool that wakes it | yes |
| Engine or game source committed with no test, or engine rules committed before `cr-checker` | `commit-nudge` hook | meta #297 | Remind at commit time of the steps a commit needs, since that is when they get skipped | yes |
| A session started new work while a checkout was off its default branch or behind GitHub | `sync-check` hook at session start | meta #374 | Check the workspace's state when a session starts, so leftover work is seen before new work begins | yes |
| Effect kinds named after a pack or a card instead of the procedure | the engine's `tests/effects/effect-ir-names.test.ts` | engine #269 | A naming rule a test enforces stays followed; one written only in a doc drifts | no |
| A new check merged without ever having failed, so it might look at the wrong thing | the `PR body` check's Broken on purpose rule, run from the base branch | meta #495, engine #1116 | A check that has never failed may test nothing; make each new check show it can fail | yes |
| Plans drifted into diaries that no script could read | `plan-status --check` in the `Plan check` workflow | meta #366 | A document format a script reads and checks stays usable; a format kept in prose drifts | yes |
| Open findings were left in finished areas with no slice to fix them | `plan-status --check` fails an open finding with no owner | meta #567 | Every open item needs an owner that will act on it, or it is never done | yes |
| A release tag was cut on a branch head instead of the default branch, so the release held code the branch did not | release-tag tests in the engine and the game, and `status.sh` failing a tag off the default branch | engine #1116, game #374, meta #490 | Build releases only from the main branch, and check that every tag is on it | yes |
| Generated tables were committed stale | the engine's `generated` CI job regenerates and compares them | engine #1116 | Generated files kept in a repository need a CI check that regenerates and compares them | yes |
| Known failures were added with no area, or kept naming an area already done | the engine's known-failures check | engine #1130, #1135 | A list of known failures needs an owner per entry, checked, or it only grows | no |
| Skills broke after another repo moved the files they name (five times) | the `Skill check` workflow's skill-paths check | meta #490 | Documents that name file paths need a check that the paths still exist | yes |
| Inner worktrees left in a meta worktree folder outlived their slice | `status.sh` warns on a leftover inner worktree | meta #490 | Report leftover working copies where the person cleaning up will see them | yes |
| A card did a shared procedure (a rez, a derez, an access, a state write) in its own copy | the CR audit's one-procedure guards in the engine | engine #928, #1168, #1172, #1175 | Once one shared function owns a procedure, a test that fails on a new copy keeps it the only one | no |
| Re-running a failed `pr-body` run after fixing the body checked the old body again (twice) | the `pr-body` workflows read the PR's body from the API when they run | meta #614, engine #1203, game #403 | A re-run must read the current input, not a copy saved when the first run started | yes |
| A reused meta worktree folder still held an earlier slice's inner worktrees (TL-leftovers-2, 7a, 7b, 7c, area 16, B1) | `.claude/scripts/slice-setup.sh`, which the brief calls: it removes merged leftovers and stops on unmerged ones | meta #614 | A setup step that reuses a folder must clear what earlier work left there, and stop on anything it cannot safely remove | yes |
| A sync removed the app's reuse folders for slice sessions, because the session-start check called every detached meta folder "in use" | `sync-check` lists a clean meta folder on `main` with no inner worktree as the app's reuse folder, and stays silent when that is all it finds | meta #674 | A check's label must say what a thing is and whether to act on it; a vague label invites the wrong fix | yes |
| A slice's watcher was a `sleep` loop, or a `gh pr checks --watch` that exited early, so the session never woke (B2, B3) | `.claude/scripts/watch.sh`, which the brief names: it exits only on a result and always ends with one. It also reads a finished job that GitHub still shows as running, which held engine #1292 for nearly two hours | meta #614, #783 | An agent's "watching CI" is a claim; give it a watcher that cannot end before the result | yes |
| `status.sh` read the game's pins from the local checkout, which was behind GitHub | `status.sh` reads pins from origin, and `slice-check` checks them | meta #614 | Read shared state from its source, not from a local copy that may be behind | yes |
| Engine PRs failed CI 2 to 6 rounds each on what a full local run catches: a failing test, a stale generated table, a broken repo check (#1258 to #1273) | the `push-gate` hook, which refuses an engine push the engine's `scripts/push-gate.mjs` has not passed at | meta #741, engine #1275 | A slow CI round should never be where a cheap local check first fails; refuse the push until it has run | yes |
| Live hidden-information leaks (CR 10.2.2a) were filed as ordinary findings (6b) | `.claude/scripts/slice-check.mjs` fails such a row without a `seat leak` or fix-now mark or a seat-view-checker verdict | meta #614 | A finding that may expose private data needs a verdict before it is filed away | no |
| A choice shipped with settings no test checked: 12 of 36 on engine #1282 and 17 of 39 on #1284, found by hand, each after a mutation round | The engine's field check, `scripts/field-check.ts`, which changes each setting of each choice a PR opens or moves and lists what no test catches; the engine's `AGENTS.md` and the slice brief say to run it before the push gate. Nothing refuses a push without it | engine #1290, meta #783 | To learn whether a setting is tested, change it and see whether a test fails | no |

A new or changed check must show it can fail. The PR that adds or changes a test, hook, lint, workflow, baseline tool or skill script breaks what it guards on purpose, shows the check failing, and says so in a "Broken on purpose" line under Proof. A check that has never failed may be looking at the wrong thing (decided 2026-12-02). Each repo's PR template asks for the line. The meta `PR body` check and the engine's `pr-body` check fail a PR that changes a check tool without it. They run the base branch's copy of the workflow and the rule, so a PR cannot loosen either by editing it; the list of check tools is in the engine's and the meta repo's `check-broken-on-purpose.mjs`.

## Monthly health check

Once a month, a session collects these numbers and adds a dated row to [`health.md`](health.md), which also says how to collect each one. A number that keeps growing is an early warning that the maintainer can read without reading code.

| Number | Where it comes from | Healthy direction |
|---|---|---|
| Primitive kinds defined, and kinds used by card JSON | `KNOWN_PRIMITIVE_KINDS` in the engine, and the card data | The two move closer together |
| Dead kinds | The engine's kind-liveness baseline | Shrinking |
| The five largest engine source files, in lines | `netrunner-engine/src` | Not growing |
| Engine test files and CI run time | The engine's tests and its latest CI run | Tests grow, CI time stays level |
| Copies of a procedure the CR audit has standardized | The audit's guards | Zero |
| Rules in `CLAUDE.md` that a check now enforces | `CLAUDE.md` against the tests and hooks | Zero, because they get deleted |
| High- and medium-confidence findings from a prompt audit of the Claude Code instructions | `/doctor prompt-audit` (see [`health.md`](health.md)) | Zero, because they get fixed |

## What we do not do

- No team process (sprints, stand-ups, story points). It coordinates people, and this project's limits are the maintainer's decisions and the proof they can check.
- No change to the four-repository, release-by-tag model. See [`CLAUDE.md`](../CLAUDE.md).
- No new plan without stage 1 and a "Shared pieces" section.
