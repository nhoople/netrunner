# Git hygiene (Netrunner repos)

Repos: `nhoople/netrunner-engine`, `nhoople/netrunner-cards-data`, `nhoople/netrunner-comprehensive-rules-data`, `nhoople/netrunner-game`. The parent `Netrunner` folder is the checkout of the meta repo [nhoople/netrunner](https://github.com/nhoople/netrunner) (branch `main`): the pin table in `README.md`, plus `CLAUDE.md`, `docs/`, and `.claude/` (the skills, hooks, agents, and shared settings). It gitignores the four repo folders and `notes.md`.



## Releases

Three kinds of release; do not invent bumps outside these.

### 1. Engine maintenance release (common)

When an engine PR changes **`src/`** and the game (or another consumer) should pick it up — outcome-test fix batches, bug fixes, small mechanics — cut a patch tag on engine after squash-merge, then in the same pass:

1. Bump `netrunner-game` `data/engine-pin.json` (tag / notes; keep cards pin unless cards also moved).
2. Update the pin table in [nhoople/netrunner](https://github.com/nhoople/netrunner).

In a plan slice, step 2 rides in the coordinator's PR: the slice reports its new tags, and the coordinator moves the pin table in the same meta PR that records the slice done, so a slice takes two meta PRs (running and done), not three. Until that PR merges, the table lags the release; `status.sh` warns about the lag and does not fail on it. Two exceptions move the table in their own PR: a release outside a plan (a `/sync`), and a slice whose own meta PR needs the new tags (the Skill check reads skill paths at the README pins, so a skill naming a path only the new release has fails until the table moves).

Cards pin stays put when the card corpus is unchanged. Semver patch on engine alone is fine.

### 2. Test-only / validator-only (no release)

Engine or cards PRs that change only tests, validators, coverage baselines, or docs: squash-merge and stop. No tag, no pin bump. (Example: one-off-kind outcome batch V.)

Exception: when the game needs something such a PR ships (engine data such as `data/cr-term-map.json`, or a shared script it imports from `deps/netrunner-engine`), cut a maintenance release as in 1 anyway, because the game reads the engine only by tag. Say in the release PR that it has no `src/` change and what the game uses. (Example: `v1.148.2`, the term check, CR audit slice P1-s; Nathaniel 2026-11-28.)

### 3. Set-complete / paired cards+engine (milestones)

Set-complete milestones (or an explicit manual cut) share one semver on cards-data and engine. After a set-complete, leave cards and engine on that paired tag. CR-data uses its own scheme. When any release tag changes, update [nhoople/netrunner](https://github.com/nhoople/netrunner) in the same pass (for a plan slice, in the coordinator's done PR, as in 1).

**Today:** a maintenance floor, not a set-complete pair. The current tags are in the [pin table](../README.md); each release's notes are on its GitHub Releases page. Do not invent bumps from version numbers quoted in older docs.

#### Set-complete checklist

Run when a pack reaches **100% clear** (or explicit deferrals documented) and `pool.json` marks the wave **`supported`**. Do **not** run after every IR slice or semver tag.

1. **Pool** — Set the wave to `supported` in `netrunner-cards-data` `data/rules/pool.json`. Every listed card must have empty `unsupported`. The cards CI accepts an explicit reason in `bookkeeping/supported-unsupported-allowlist.json`; the engine's pool test accepts none, because that file is not vendored.
2. **Pin pair** — Final cards annotated tag `vX.Y.0` and matching engine `data/cards-pin.json` bump + annotated engine tag on the pin merge commit (same semver on both repos at set-complete). An engine-only maintenance release may advance the engine tag alone when the card corpus does not change.
3. **Milestone Releases** — Official GitHub Releases on **both** cards-data and engine at that set-complete tag (or an explicit manual release). Engine-only maintenance releases (patch tags when `src/` changes and consumers should pick them up) are separate — see [`git-hygiene.md`](git-hygiene.md).
4. **README pairing** — Update Cards ↔ engine pairing sections in both repo READMEs.
5. **Project docs** — Refresh [`roadmap.md`](roadmap.md) (baseline semver, the supported / not-in-corpus summary, wait/next kickoff).
6. **Gate summary** — Record set-complete outcome (counts, smoke, deferrals) on the set-complete PR. An optional short note in the project store stays a receipt, not a second plan.
7. **CR adherence pass** — Sample high-risk cards in the wave against [`cr-adherence-gate.md`](https://github.com/nhoople/netrunner-engine/blob/master/docs/cr-adherence-gate.md) (timing, cannot/prevent, damage/tags/traces, install/rez, run structure). Fix **mismatch**-class findings or document explicit deferrals with CR cites on the set-complete PR.
8. **Interaction smoke** — Sample cross-card pairs from [`interaction-smoke-samples.md`](https://github.com/nhoople/netrunner-engine/blob/master/docs/interaction-smoke-samples.md) (prevent×cost, blank×host, interrupt chains, etc.); record pass/fail/defer in the set-complete summary. Required at set-complete for each **new** pack. One-time Gateway→VP corpus pass already shipped via engine [#193](https://github.com/nhoople/netrunner-engine/pull/193) (`tests/confidence-*.test.ts`).
9. **Context prune** — Delete mid-wave progress, pin/tag status, and handoff notes after set-complete; keep `internal/` small (`README`, optional in-flight wave only). Fix broken `docs/` links. Do **not** recreate `internal/archive/` bulk.

## End of session

Do this when the day's work stops, for each of the four repos. Pins stay on the current release tags unless a release in this session was intended (including an engine maintenance release above).

1. If `master` has commits that are not on `origin/master`, move them onto a new `claude/<descriptive-name>` branch. `master` is protected and cannot take a direct push.
2. Push the `claude/*` branch. Open a pull request if one is not already open, or update the open one. Write the body from the repo's `.github/PULL_REQUEST_TEMPLATE.md`, every heading filled (`n/a` or `none` with a reason is fine). `gh pr create --body` does not load the template. In the engine and the game, the `pr-body` check fails a PR whose Proof, Review, or "Found, not fixed" heading is missing or empty. In the engine and the meta repo, it also fails a PR that changes a check tool without a "Broken on purpose:" line under Proof. Editing the description reruns it.
3. When that repo's required check is green, squash-merge. GitHub deletes the branch.
4. Check out `master` and pull. Local `master` then matches GitHub.
5. Leave the checkout on `master` unless a new task has already started on a branch.
6. After a wave of merges, prune stale **local** `claude/*` branches whose remotes are gone (`git fetch --prune origin`, then delete local branches whose tips are in `master`).

Then do the same for the meta repo (the `Netrunner` folder itself), with these differences: its branch is `main`; its ruleset `main-protection` requires a PR and the required checks in [Ruleset notes](#ruleset-notes), so squash-merge once they pass. Its branch is deleted on merge, as in the other four repos. Leave it on `main`.

If the game's pins moved in this pass, run the `play-check` smoke (`node .claude/skills/play-check/play-check.mjs --smoke`): 30 steps of a match on the new pins, no screenshots. A failure goes to Nathaniel as a finding.

If the read-only upstream reference clones sit beside the workspace folder (`../upstream`), first report what they would bring in that touches our cards, decks, or catalog pin (the `sync` skill's status report does this), then fast-forward each one so the next session reads current code. Nothing builds against them, so this ships nothing; what the report flags goes to Nathaniel as findings.

Last, run `bash .claude/skills/sync/status.sh --final`. It fails unless every checkout outside running slices is level: on its default branch, matching GitHub, clean, with no branch or open `claude/*` PR that no worktree holds, every release tag on its repo's default branch, the upstream clones pulled, and a passing smoke run on the game's current pins. A branch held by a worktree is a running slice's and is left alone. The sync is not done while this fails: fix what it names, or report each line it prints and why it stays.

If the session ends without this pass, the next session runs it before new work.

## `claude/*` branch lifecycle

1. **Create** `claude/<descriptive-name>` off current `master`.
2. **Open PR** → squash-merge (merge commits off; `delete_branch_on_merge` on).
3. **After merge**, remote head usually auto-deletes. If a merged/closed `claude/*` remote remains, delete it. Local leftovers are safe to delete once the tip is on `master`.
4. **Leave alone:** open-PR heads, tags, Releases (current floor tags), and anything not clearly a leftover draft.

## When to prune

- After a set-complete Release or a large wave of merges, when remote or local `claude/*` piles up.
- Safe delete only if the PR is **merged or closed** (or the tip is fully contained in `master` with no open PR).
- Then `git fetch --prune origin` on each checkout to drop stale local tracking refs.
- If a ruleset blocks a delete, report and skip — do not force-push `master`.

## What NOT to delete

- Open PR branches
- Tags and GitHub Releases (unless clearly erroneous **drafts**)
- `master` history (no force-push)
- Paired floor tags on cards/engine (and current maintenance floor tags)

## Repo settings (live)

| Item | engine | cards-data | CR-data | game |
|------|--------|------------|---------|------|
| Squash + rebase on; merge commits **off** | ✅ | ✅ | ✅ | ✅ |
| Squash title `PR_TITLE` / message `COMMIT_MESSAGES` | ✅ | ✅ | ✅ | ✅ |
| `delete_branch_on_merge` | ✅ | ✅ | ✅ | ✅ |
| Branch ruleset `master-protection` | ✅ | ✅ | ✅ | ✅ |
| Tag ruleset `release-tags` (`v*`) | ✅ | ✅ | ✅ | ✅ |
| Dependabot | Actions+npm minor/patch | Actions | Actions | Actions only (npm omitted; engine is a path pin) |
| CI workflow job | `test` | `validate` | `transform-validate` | `test` |
| CODEOWNERS / required reviews | absent (intentional) | same | same | same |

### Ruleset notes

- **`master-protection`:** no deletions, no force-push; require PR; **0** approvals; required checks `test` and `pr-body` (engine and game) / `validate` (cards) / `transform-validate` (CR).
- **`release-tags`:** protects `refs/tags/v*` from deletion and force-push, so a wrong tag cannot be deleted, re-created or moved. Tag only the squash commit that merged the release PR, after the REST API shows it merged. If a tag lands anywhere else, ask Nathaniel. When the default branch has the same tree under another commit, list the tag in the check's known list (each repo's `check-release-tags` script) and in `.claude/skills/sync/off-branch-tags.txt` with that commit, as for engine `v1.148.5`. Otherwise tag the merge commit as the next patch version.
- **Meta repo `main-protection`:** the same rules on `main` (no deletions, no force-push, require PR, **0** approvals), with required checks `public-check`, `pr-body` (the `PR body` workflow; required since 2026-12-02), `hook-check`, `plan-check`, `skill-check` and `workflow-lint` (required since 2026-12-21). No tag ruleset: the meta repo has no releases. Its merge settings match the four repos in the table above: squash and rebase on, merge commits off, squash title `PR_TITLE` and message `COMMIT_MESSAGES`, and `delete_branch_on_merge` on. They were set on 2026-12-15; until then it kept GitHub's defaults, and four merged `claude/*` branches stayed on GitHub.
- **Bypass:** only the admin role, in all nine rulesets. A bypass for an app that is no longer connected makes GitHub reject every edit to that ruleset; the stale Cursor app entry was removed from all of them on 2026-11-19 for that reason.
- **Changing settings:** an agent's `gh` token can change repo settings (`PATCH /repos/{owner}/{repo}`), as it did for the meta merge settings on 2026-12-15, but only after Nathaniel agrees to the change. Ruleset edits have not been tried from an agent since; if one returns 403, Nathaniel applies it. Old payloads live in this doc's git history.

## CI gate

Do not continue the next pack (or cut a set-complete or maintenance Release) while engine or cards `master` CI is red — pause, fix, resume when green. Do not merge game work while game `master` CI is red.
