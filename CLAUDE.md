# Netrunner workspace

This folder is the checkout of `nhoople/netrunner` (branch `main`), the meta repo. It tracks the pin table in `README.md` (which engine, cards, and Comprehensive Rules versions go together), this file, `docs/`, and `.claude/` (the skills, hooks, agents, and shared settings). It is public: keep secrets, local paths, and personal notes out of it. Its `Public check` workflow fails a PR that adds a local path, an email address, or a secret. A `PreToolUse` hook (`.claude/hooks/public-check.mjs`) runs the same check before a `git commit` or `git push` in the meta repo and blocks it on a hit. `notes.md` stays local (gitignored).

Inside it are four separate git repositories, gitignored by the meta repo (not submodules):

- `netrunner-engine`: the rules engine
- `netrunner-cards-data`: card definitions (dataset with its own versions and CI)
- `netrunner-comprehensive-rules-data`: the Comprehensive Rules (CR) dataset
- `netrunner-game`: the match host

Each repo's setup and test commands are in its own `AGENTS.md`, which its one-line `CLAUDE.md` loads. This file does not repeat them.

Run git for one of the four inside its folder (`git -C netrunner-engine ...`). Git run from this folder acts on the meta repo.

Commands that throw away uncommitted work (`git reset --hard`, `git clean`, `git checkout -- <path>`, `git restore`, `git stash drop` or `clear`) are denied in `.claude/settings.json`, because several sessions share these checkouts and the work cannot be recovered. Commit or stash instead, and ask Nathaniel to run one if it is truly needed.

## Code navigation (LSP)

The TypeScript and Python language servers are installed, but the `LSP` tool is deferred: load it with `ToolSearch` (`select:LSP`) before the first call.

- Before an LSP lookup, `cd` into the repo that holds the file. The LSP tool drops results that the current folder's git ignores, and the meta repo ignores all four repos, so from here every result is filtered out. `hover` works either way.
- Use `findReferences` before changing the signature or behavior of an exported function or type in `netrunner-engine` or `netrunner-game`, and to list the callers of a symbol.
- Use `goToDefinition` or `workspaceSymbol` to find where a TypeScript symbol is defined, and `hover` for its type.
- Grep stays right for string literals, comments, log text, effect kind strings, card JSON, and CR text.

A `PreToolUse` hook (`.claude/hooks/lsp-nudge.mjs`) reminds a session of this when a grep looks for a camelCase or PascalCase symbol in the engine or game.

## CR and card lookups

Use the `lookup` skill (`node .claude/skills/lookup/lookup.mjs`) for CR text by number or keyword, a card's printed text, abilities and IR, its rulings, and which cards use an effect kind. It reads the engine's pinned `vendor/` data. Do not write a one-off `python3 -c` or `node -e` parser for these.

## Waiting

Do not wait with `sleep` in a foreground command. For a PR's CI, use the `ccd_pr` tools. For other CI runs, run `gh run watch <id> --exit-status` with `run_in_background`. For long tests or scripts, use `run_in_background`, or the `Monitor` tool (deferred) to wait for a condition. A `PreToolUse` hook (`.claude/hooks/wait-nudge.mjs`) reminds a session of this.

The repos stay separate. The game and the engine consume the others by release tag, not by `master` and not as workspace packages. Do not recommend merging the repositories, an npm workspace, or Turborepo unless asked to change that release model.

Project docs live in `docs/` (roadmap, git hygiene, audits). Current versions live only in the pin files and the README pin table: link the table instead of restating a version.

## How we work

Work follows the loop in `docs/how-we-work.md`: decide, plan, build, prove, sustain. Nathaniel is not a software engineer, so he decides and accepts, and agents build and check.

- A new plan in `docs/plans/` starts with the `grill` skill and uses the plan format in that doc, including "Shared pieces". The meta repo's `Plan check` fails a plan that breaks the format. Move a plan to `docs/plans/done/` when its "Done" is true.
- When Nathaniel asks where things stand, use the `plan-status` skill: it draws each plan's progress from the plans themselves.
- Each slice ends with proof he can see without reading code, named in its PR.
- When he corrects the same mistake twice, fix it and add a check that fails on it, then delete the rule here that the check replaces.

## Check the Comprehensive Rules

Before changing engine behavior, what a seat can see, or how the table presents a zone, read the relevant nodes in `netrunner-comprehensive-rules-data` (at the pin in `netrunner-engine/data/cr-pin.json`). Card text wins on a direct contradiction (CR 1.2.1).

- Cite the rule number the change follows.
- If the CR itself is the problem (a case no rule covers, unclear wording, a missing or wrong example, a typo), record it in `docs/cr-suggestions.md`, or in the PR's "Found, not fixed" section when the work is in another repo. A problem in any other project that is not ours (netrunnerdb.com's rulings, the card catalog, jinteki.net) goes in `docs/upstream-suggestions.md` the same way. Nathaniel decides what to send: never post to the CR's repository or any other project's.
- Do not hide information that rule says that seat may see, and do not reveal information it says they may not.
- If the pinned engine disagrees with the CR, say so. Do not paper over it in the table, and do not bump the pin unless a release is intended.
- Before committing an engine rules change, run the `cr-checker` agent on the diff and address what it reports.
- Before committing a `netrunner-game` change to a seat snapshot, the product client, or automatic passing, run the `seat-view-checker` agent on the diff and address what it reports.

## Product UI proof

Use the `play-check` skill (`node .claude/skills/play-check/play-check.mjs`) to play a match and save `/play/` screenshots for every seat at phone and desktop widths. It is the screenshot proof for a UI slice. It does not replace the played match by hand in the browser pane, which checks clicking, dragging, and the primary button.

## Tests before updating a repo

Rules belong in `netrunner-engine`, card definitions in `netrunner-cards-data`, and the match host in `netrunner-game`. `deps/` and `vendor/` are local checkouts and are not the repos.

Before committing in any of those repos:

- Add or update a test there for the behavior. A game test does not cover an engine rules change.
- Run the checks that repo's `AGENTS.md` lists and leave them passing.
- If a change needs card data the engine pin does not have yet, the engine suite still has to pass against the pinned catalog.

To try something in a scratch test outside the repo, run it from `netrunner-engine` with the test's own folder as the root: `npx vitest run --root <its folder> <its file name> --silent=false`. Never use `--root /`: vitest then searches the whole disk and runs out of memory. A `PreToolUse` hook (`.claude/hooks/heavy-nudge.mjs`) refuses it.

A `PreToolUse` hook (`.claude/hooks/commit-nudge.mjs`) reminds a session of this, and of `cr-checker`, when it commits engine or game source with no test file, or engine source before running `cr-checker`. Another (`.claude/hooks/push-gate.mjs`) refuses an engine `git push` until the engine's push gate (`scripts/push-gate.mjs`, run through `heavy.sh` as the engine's `AGENTS.md` says) has passed at what it sends.

## Effect IR names

Applies when editing `netrunner-engine/src/effects/**/*.ts`, `netrunner-cards-data/data/**/*.json`, or `netrunner-cards-data/scripts/**/*.py`.

Kinds are snake_case. A kind names the procedure: verb, then object (`trash_program`, `gain_credits`, `unless`). The allowed verbs are `PROCEDURE_VERBS` in `netrunner-engine/src/effects/primitiveNames.ts`.

- `may_` means the player may decline. `corp_` or `runner_` may name the actor before the verb.
- Amounts, sides, zones, and filters are fields. Do not mint a new kind for a new number.
- Do not prefix a kind with a pack code (`dtwn_`, `cotc_`, `tdatd_`, `win_`, and the rest of `PACK_CODE_PREFIXES`) or a card title.
- The card title goes in the comment on the primitive. A one-off stays composed from `seq`, `do`, `if`, `prevent`, and `choose` when that composition is clear.
- `_resolve`, `_pick`, and `_continue` are follow-ups the engine builds during an open choice. They are not the name of the printed ability.
- Fields are camelCase. `choose_card` fills `$chosen` into `then`.

Card data writes the procedure names. A new kind that skips the verb rule fails `tests/effects/effect-ir-names.test.ts`. Do not bump the cards pin unless a release is intended.

## End-of-session sync

When Nathaniel ends the session or the day's work, run `/sync` (`.claude/skills/sync/`) before stopping. It follows the end-of-session steps and release policy in `docs/git-hygiene.md`, which is the one source for them. If a later session finds a repo off that state, finish the sync before new work. A `SessionStart` hook (`.claude/hooks/sync-check.mjs`) checks the five checkouts when a session opens and reports what is off, kept apart from branches and worktrees a running slice session may own.
