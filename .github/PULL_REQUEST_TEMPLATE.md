## Summary

<!-- What changed and why (1–3 bullets). -->

## Proof

<!-- How the maintainer can see this working without reading code: a played match or the part of one this changes, a before-and-after screenshot or recording, or a test whose name states the behavior in plain words. Docs, tooling, or dependency-only PRs: `n/a — <reason>`. -->

<!-- A new or changed check (a workflow, a script in .github/scripts, a hook, or a skill's code) shows it can fail: break what it guards on purpose, watch the check fail, and add this line here, then put the break back:
Broken on purpose: <what you broke, and how the check failed>
When no check changed, write `Broken on purpose: n/a — <reason>`. See "Sustain" in https://github.com/nhoople/netrunner/blob/main/docs/how-we-work.md. The `PR body` check fails a PR that changes a check tool (`.github/scripts/check-broken-on-purpose.mjs` lists them) without the line. -->

## Review

<!-- For a code change: the `code-reviewer` agent's level, what it found, and what was fixed or why not. Otherwise: `none — <reason>`. -->

## Found, not fixed

<!-- Each thing noticed that this PR does not change: what it is, where it went (issue, plan, or a fix-now session), and why. See "Findings" in https://github.com/nhoople/netrunner/blob/main/docs/how-we-work.md. Write `none` if nothing. -->

## Pins

- [ ] Unchanged
- [ ] The pin table in `README.md` moved to release tags (never `master`), matching the game and engine pin files. A plan slice's new pins move here in the coordinator's PR that records the slice done, not in a PR of their own
