// Tests for status.sh and upstream_report.py, on throwaway git repos built
// here: a workspace of five checkouts with bare "origin" remotes, and
// upstream reference clones. A fake `gh` stands in for GitHub.
// Run: node --test .claude/skills/sync/

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const INNER = ["netrunner-engine", "netrunner-cards-data", "netrunner-comprehensive-rules-data", "netrunner-game"];
const PINS = { engine: "v1.0.0", cards: "v1.0.0", cr: "v26.03" };

const git = (cwd, ...args) =>
  execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=test@example.com", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A repo at `path` on `base` with one commit, pushed to a bare origin in `remotes`. */
function repo(path, remotes, base, files) {
  const origin = join(remotes, `${path.split("/").at(-1)}.git`);
  mkdirSync(origin, { recursive: true });
  git(origin, "init", "-q", "--bare", "-b", base);
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q", "-b", base);
  for (const [f, text] of Object.entries(files)) write(join(path, f), text);
  git(path, "add", "-A");
  git(path, "commit", "-q", "-m", "init");
  git(path, "remote", "add", "origin", origin);
  git(path, "push", "-q", "-u", "origin", base);
  return origin;
}

function commit(path, files, message = "change") {
  for (const [f, text] of Object.entries(files)) write(join(path, f), text);
  git(path, "add", "-A");
  git(path, "commit", "-q", "-m", message);
}

const pinJson = (tag) => `${JSON.stringify({ tag })}\n`;

const pinTable = ({ engine, cards, cr }) =>
  [
    "| Repository | Role | Current pin |",
    "| --- | --- | --- |",
    `| [netrunner-engine](https://github.com/x/netrunner-engine) | engine | [\`${engine}\`](https://github.com/x/netrunner-engine/releases/tag/${engine}) |`,
    `| [netrunner-cards-data](https://github.com/x/netrunner-cards-data) | cards | [\`${cards}\`](https://github.com/x/netrunner-cards-data/releases/tag/${cards}) |`,
    `| [netrunner-comprehensive-rules-data](https://github.com/x/netrunner-comprehensive-rules-data) | CR | [\`${cr}\`](https://github.com/x/netrunner-comprehensive-rules-data/releases/tag/${cr}) |`,
    "",
  ].join("\n");

function smokeStamp(root, pins, ended = "budget") {
  write(join(root, "netrunner-game/test-results/play-check-smoke/summary.json"), JSON.stringify({ ended, steps: 30, pins }));
}

/** A workspace that /sync would call level. */
function workspace() {
  const base = mkdtempSync(join(tmpdir(), "sync-status-"));
  const root = join(base, "Netrunner");
  const remotes = join(base, "remotes");
  const sync = ".claude/skills/sync";
  repo(root, remotes, "main", {
    ".gitignore": `${INNER.map((r) => `/${r}/`).join("\n")}\n/.claude/worktrees/\n`,
    [`${sync}/status.sh`]: readFileSync(join(here, "status.sh"), "utf8"),
    [`${sync}/upstream_report.py`]: readFileSync(join(here, "upstream_report.py"), "utf8"),
    [`${sync}/github_checks.py`]: readFileSync(join(here, "github_checks.py"), "utf8"),
    [`${sync}/nrdb_rulings.py`]: readFileSync(join(here, "nrdb_rulings.py"), "utf8"),
    [`${sync}/off-branch-tags.txt`]: "# repo tag why\n",
    // status.sh reads the pin table with skill-paths.mjs --pins.
    ".github/scripts/skill-paths.mjs": readFileSync(join(here, "../../../.github/scripts/skill-paths.mjs"), "utf8"),
    ".claude/hooks/sync-check.mjs": readFileSync(join(here, "../../hooks/sync-check.mjs"), "utf8"),
    "README.md": pinTable(PINS),
  });
  repo(join(root, "netrunner-engine"), remotes, "master", {
    "src/index.ts": "x\n",
    "data/cards-pin.json": pinJson(PINS.cards),
    "data/cr-pin.json": pinJson(PINS.cr),
  });
  repo(join(root, "netrunner-cards-data"), remotes, "master", { "data/print/printed/sure-gamble.json": "{}\n" });
  repo(join(root, "netrunner-comprehensive-rules-data"), remotes, "master", { "data/nodes.json": "[]\n" });
  repo(join(root, "netrunner-game"), remotes, "master", {
    ".gitignore": "test-results/\n",
    "data/engine-pin.json": pinJson(PINS.engine),
    "data/cards-pin.json": pinJson(PINS.cards),
    "data/cr-pin.json": pinJson(PINS.cr),
  });
  for (const r of INNER) {
    git(join(root, r), "tag", r === "netrunner-comprehensive-rules-data" ? "v26.03" : "v1.0.0");
    git(join(root, r), "push", "-q", "origin", "--tags");
  }
  smokeStamp(root, PINS);
  // A fake gh: prints $FAKE_GH/<command>-<subcommand>-<repo> (issue-view-netrunner-engine) or else
  // $FAKE_GH/<command>-<repo> (pr-netrunner-game) when it exists, else nothing; fails when $FAKE_GH/fail exists.
  const bin = join(base, "bin");
  // `gh api repos/nhoople/<path>` is github_checks.py: it prints $FAKE_GH/nhoople/<path without its query>,
  // with / as _, else what GitHub sends when nothing is there.
  write(
    join(bin, "gh"),
    '#!/bin/sh\n[ -f "$FAKE_GH/fail" ] && exit 1\ncase "$1 $2" in "api repos/nhoople/"*)\n  p="${2#repos/nhoople/}"; p="${p%%\\?*}"; f="$FAKE_GH/nhoople/$(echo "$p" | tr / _)"\n  if [ -f "$f" ]; then cat "$f"; else case "$p" in */workflows) echo "{\\"workflows\\":[]}" ;; */runs) echo "{\\"workflow_runs\\":[]}" ;; *) echo "[]" ;; esac; fi\n  exit 0 ;;\nesac\nrepo=""; prev=""\nfor a in "$@"; do [ "$prev" = "-R" ] && repo="${a#*/}"; prev="$a"; done\nf="$FAKE_GH/$1-$2-$repo"\n[ -f "$f" ] || f="$FAKE_GH/$1-$repo"\n[ -f "$f" ] && cat "$f"\nexit 0\n',
  );
  chmodSync(join(bin, "gh"), 0o755);
  mkdirSync(join(base, "gh"));
  crChangelogs({ gh: join(base, "gh") }, ["25.08", "26.03", "XX.XX"]);
  return { base, root, remotes, bin, gh: join(base, "gh") };
}

/** What the fake gh lists as the CR's data/changelogs/ (the only `gh api` call outside nhoople/). */
function crChangelogs(ws, versions) {
  write(join(ws.gh, "api-"), versions.map((v) => `${v}.yaml\n`).join(""));
}

function status(ws, args = [], script = join(ws.root, ".claude/skills/sync/status.sh")) {
  const r = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${ws.bin}:${process.env.PATH}`, FAKE_GH: ws.gh },
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

function inWorkspace(fn) {
  const ws = workspace();
  try {
    fn(ws);
  } finally {
    rmSync(ws.base, { recursive: true, force: true });
  }
}

// ---- status.sh

test("status.sh --final passes on a level workspace", () =>
  inWorkspace((ws) => {
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Level: every checkout matches GitHub/);
    assert.match(r.out, /ran on engine v1\.0\.0, cards v1\.0\.0, cr v26\.03: ended budget/);
  }));

test("status.sh reads the pins from origin, not a main checkout that is behind it", () =>
  inWorkspace((ws) => {
    // origin's game pins engine v1.0.1; the local game checkout is a commit behind.
    const game = join(ws.root, "netrunner-game");
    commit(game, { "data/engine-pin.json": pinJson("v1.0.1") });
    git(game, "push", "-q", "origin", "master");
    git(game, "reset", "-q", "--hard", "HEAD~1");
    const pins = status(ws, ["--pins"]);
    assert.equal(pins.code, 0, pins.out);
    assert.equal(pins.out, "game.engine=v1.0.1\ngame.cards=v1.0.0\ngame.cr=v26.03\nengine.cards=v1.0.0\nengine.cr=v26.03\n");
    const r = status(ws);
    assert.match(r.out, /game pins engine v1\.0\.1/);
    assert.match(r.out, /engine: table v1\.0\.0 \| game pins v1\.0\.1/);
  }));

test("status.sh warns, without failing, while the README pin table lags a release the game already pins", () =>
  inWorkspace((ws) => {
    let r = status(ws, ["--final"]);
    assert.match(r.out, /engine: table v1\.0\.0 \| game pins v1\.0\.0/);
    assert.doesNotMatch(r.out, /pin table lags/);
    // A slice released engine v1.0.1 and moved the game's pin; its done PR has not moved the table yet.
    const engine = join(ws.root, "netrunner-engine");
    commit(engine, { "src/index.ts": "fix\n" });
    git(engine, "push", "-q", "origin", "master");
    git(engine, "tag", "v1.0.1");
    git(engine, "push", "-q", "origin", "v1.0.1");
    const game = join(ws.root, "netrunner-game");
    commit(game, { "data/engine-pin.json": pinJson("v1.0.1") });
    git(game, "push", "-q", "origin", "master");
    smokeStamp(ws.root, { ...PINS, engine: "v1.0.1" });
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: the README pin table differs from the game's pins \(engine v1\.0\.0 in the table, v1\.0\.1 in the game\): the coordinator's done PR for the slice that released moves it/);
    // The done PR moves the table: no warning.
    commit(ws.root, { "README.md": pinTable({ ...PINS, engine: "v1.0.1" }) });
    git(ws.root, "push", "-q", "origin", "main");
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /pin table lags/);
  }));

// The weekly full-game run's report as the issue holds it: the workflow's
// first line, then the report, whose first line names the new breaks
// (the engine's tests/playout/full-games.ts, newBreaksMarker).
const fullGameReport = (newKeys) =>
  [
    "Full-game playouts (`npm run playouts:full`, seeds 1–200 per format) on `master` (workflow_dispatch): https://github.com/nhoople/netrunner-engine/actions/runs/123",
    "",
    "This run reports and does not fail.",
    "",
    `<!-- full-games-known: new=${newKeys.join(",")} -->`,
    "",
    "1800 playouts played to the end.",
  ].join("\n");

function weeklyIssue(ws, report) {
  write(join(ws.gh, "issue-list-netrunner-engine"), "1133\n");
  write(join(ws.gh, "issue-view-netrunner-engine"), `${report}\n`);
}

test("status.sh warns, without failing --final, while the weekly full-game report lists a break not on the engine's known list", () =>
  inWorkspace((ws) => {
    weeklyIssue(ws, fullGameReport(["startup#12#REFUSED", "eternal#5#NO_ZONE"]));
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /issue #1133, run 123: 2 new break\(s\) not on the full-game known list on origin\/master: startup 12 REFUSED, eternal 5 NO_ZONE/);
    assert.match(r.out, /warning: the weekly full-game report \(netrunner-engine issue #1133, run 123\) lists 2 new break\(s\) .* adds it to the known list/);
    // The coordinator adds one to the engine's list on master: only the other still warns.
    const engine = join(ws.root, "netrunner-engine");
    const entry = (format, deckSeed, code) => ({ format, deckSeed, step: 300, code, recorded: "2026-12-02", detail: "x", area: "area 11" });
    const list = (...entries) => `${JSON.stringify({ steps: 2000, entries })}\n`;
    commit(engine, { "tests/fixtures/playout-seeds-full-games.json": list(entry("startup", 12, "REFUSED")) });
    git(engine, "push", "-q", "origin", "master");
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /lists 1 new break\(s\) not on the full-game known list on origin\/master: eternal 5 NO_ZONE\./);
    // Both on the list: the warning is off.
    commit(engine, { "tests/fixtures/playout-seeds-full-games.json": list(entry("startup", 12, "REFUSED"), entry("eternal", 5, "NO_ZONE")) });
    git(engine, "push", "-q", "origin", "master");
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /issue #1133, run 123: 2 new break\(s\), all on the known list on origin\/master since/);
    assert.doesNotMatch(r.out, /warning: the weekly full-game report/);
  }));

test("status.sh gives no full-game warning when the latest weekly report lists nothing new, or no issue is open", () =>
  inWorkspace((ws) => {
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /no open issue titled "Weekly report: full-game playouts"/);
    weeklyIssue(ws, fullGameReport([]));
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /issue #1133, run 123: nothing new/);
    assert.doesNotMatch(r.out, /warning: the weekly full-game report/);
  }));

test("status.sh warns when the latest weekly full-game report has no new-break line to read", () =>
  inWorkspace((ws) => {
    weeklyIssue(ws, "Full-game playouts (`npm run playouts:full`) on `master` (schedule): https://github.com/nhoople/netrunner-engine/actions/runs/77\n\n**No report: no format's results could be merged.**");
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: the weekly full-game report \(netrunner-engine issue #1133, run 77\): the latest report has no new-break line/);
  }));

/** What the fake gh answers for repos/nhoople/<path>. */
const onGitHub = (ws, path, body) => write(join(ws.gh, "nhoople", path.replaceAll("/", "_")), JSON.stringify(body));
const finishedRun = (conclusion, day) => ({ conclusion, created_at: `${day}T04:00:00Z`, html_url: `https://example.com/${day}` });

test("status.sh says so when GitHub has nothing open against the repos", () =>
  inWorkspace((ws) => {
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /nothing open: no security alert/);
  }));

test("status.sh warns, without failing --final, about security alerts, and never prints a secret", () =>
  inWorkspace((ws) => {
    const alert = (severity, fix) => ({
      dependency: { package: { name: "minimatch" }, scope: "development" },
      security_vulnerability: { severity, first_patched_version: fix && { identifier: fix } },
    });
    onGitHub(ws, "netrunner-game/dependabot/alerts", [alert("medium", "11.0.25"), alert("high", null)]);
    onGitHub(ws, "netrunner/secret-scanning/alerts", [{ number: 3, secret_type_display_name: "Some Token", secret: "hunter2" }]);
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: netrunner-game: 2 open security alert\(s\) for minimatch \(high, development use\), fixed in 11\.0\.25/);
    assert.match(r.out, /warning: netrunner: open secret alert #3 \(Some Token\)/);
    assert.doesNotMatch(r.out, /hunter2/);
  }));

test("status.sh warns about an open scheduled-check issue, not about other issues", () =>
  inWorkspace((ws) => {
    onGitHub(ws, "netrunner-engine/issues", [
      { number: 7, title: "Scheduled check failed: 200-seed playouts" },
      { number: 8, title: "Weekly report: full-game playouts" },
      { number: 9, title: "Scheduled check failed: a PR about it", pull_request: {} },
    ]);
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: netrunner-engine: open issue #7: Scheduled check failed: 200-seed playouts/);
    assert.doesNotMatch(r.out, /open issue #[89]/);
  }));

test("status.sh warns about a failed weekly workflow that a newer passing CI run would hide", () =>
  inWorkspace((ws) => {
    const flow = (id, name, state = "active") => ({ id, name, state });
    onGitHub(ws, "netrunner-engine/actions/workflows", {
      workflows: [flow(1, "CI"), flow(2, "Playouts"), flow(3, "Fixed since"), flow(4, "Switched off", "disabled_manually")],
    });
    const runs = (id, ...list) => onGitHub(ws, `netrunner-engine/actions/workflows/${id}/runs`, { workflow_runs: list });
    runs(1, finishedRun("success", "2026-12-30"));
    // A cancelled run says nothing: the failure before it still stands.
    runs(2, finishedRun("cancelled", "2026-12-29"), finishedRun("failure", "2026-12-28"));
    runs(3, finishedRun("success", "2026-12-28"), finishedRun("failure", "2026-12-21"));
    runs(4, finishedRun("failure", "2026-12-28"));
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: netrunner-engine: the latest finished "Playouts" run on master ended failure \(2026-12-28\)/);
    assert.doesNotMatch(r.out, /latest finished "(CI|Fixed since|Switched off)"/);
  }));

test("status.sh warns when Dependabot's fix for an open alert failed, though a later Actions update passed", () =>
  inWorkspace((ws) => {
    onGitHub(ws, "netrunner-game/dependabot/alerts", [
      { dependency: { package: { name: "minimatch" } }, security_vulnerability: { severity: "medium" } },
    ]);
    onGitHub(ws, "netrunner-game/actions/workflows", {
      workflows: [{ id: 5, name: "Dependabot Updates", state: "active", path: "dynamic/dependabot/dependabot-updates" }],
    });
    const job = (name, conclusion, day) => ({ ...finishedRun(conclusion, day), name: `${name} - Update #1` });
    onGitHub(ws, "netrunner-game/actions/workflows/5/runs", {
      workflow_runs: [
        job("github_actions in /.", "success", "2026-12-28"),
        job("npm_and_yarn in /. for vite", "failure", "2026-12-17"), // no open alert: fixed another way
        job("npm_and_yarn in /. for ws, minimatch", "failure", "2026-12-05"),
        job("npm_and_yarn in /. for minimatch", "failure", "2026-12-04"),
        job("github_actions in /.", "failure", "2026-12-01"),
        job("pip in /.", "failure", "2025-10-03"), // no longer scheduled
        job("docker in /.", "failure", new Date().toISOString().slice(0, 10)),
      ],
    });
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: netrunner-game: Dependabot's latest run for minimatch \(npm_and_yarn in \/\.\) ended failure \(2026-12-05\)/);
    assert.match(r.out, /Dependabot's latest run for its scheduled update \(docker in \/\.\) ended failure/);
    assert.equal(r.out.match(/warning: .*Dependabot's latest run/g).length, 2, r.out);
  }));

test("status.sh keeps a failed workflow it found when a later read fails, and warns when every recent run was cancelled", () =>
  inWorkspace((ws) => {
    const flow = (id, name) => ({ id, name, state: "active" });
    onGitHub(ws, "netrunner-engine/actions/workflows", { workflows: [flow(1, "Playouts"), flow(2, "Unreadable")] });
    onGitHub(ws, "netrunner-engine/actions/workflows/1/runs", { workflow_runs: [finishedRun("failure", "2026-12-28")] });
    onGitHub(ws, "netrunner-engine/actions/workflows/2/runs", {});
    onGitHub(ws, "netrunner-game/actions/workflows", { workflows: [flow(3, "Weekly")] });
    onGitHub(ws, "netrunner-game/actions/workflows/3/runs", { workflow_runs: [finishedRun("cancelled", "2026-12-28")] });
    const r = status(ws);
    assert.match(r.out, /warning: netrunner-engine: the latest finished "Playouts" run on master ended failure/);
    assert.match(r.out, /warning: netrunner-engine: could not read all its workflow runs/);
    assert.match(r.out, /warning: netrunner-game: none of the last 1 "Weekly" runs on master passed or failed/);
  }));

test("status.sh warns when it cannot read GitHub's alerts, instead of saying nothing is open", () =>
  inWorkspace((ws) => {
    write(join(ws.gh, "fail"), "");
    const r = status(ws);
    assert.match(r.out, /warning: netrunner-game: could not read all its Dependabot alerts/);
    assert.match(r.out, /warning: netrunner-engine: could not read all its workflow runs/);
    assert.doesNotMatch(r.out, /nothing open/);
  }));

test("status.sh fails when a release tag is not reachable from the default branch", () =>
  inWorkspace((ws) => {
    const engine = join(ws.root, "netrunner-engine");
    git(engine, "switch", "-q", "-c", "release");
    commit(engine, { "src/index.ts": "release only\n" });
    git(engine, "tag", "v1.0.1");
    git(engine, "push", "-q", "origin", "v1.0.1");
    git(engine, "switch", "-q", "master");
    git(engine, "branch", "-q", "-D", "release");
    const r = status(ws);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /tag v1\.0\.1: NOT reachable from origin\/master/);
    assert.match(r.out, /FAIL: netrunner-engine: release tag v1\.0\.1 is not reachable from origin\/master/);
  }));

test("status.sh passes a protected off-branch tag that off-branch-tags.txt lists", () =>
  inWorkspace((ws) => {
    const engine = join(ws.root, "netrunner-engine");
    git(engine, "switch", "-q", "-c", "release");
    commit(engine, { "src/index.ts": "release only\n" });
    git(engine, "tag", "v1.0.1");
    git(engine, "switch", "-q", "master");
    git(engine, "branch", "-q", "-D", "release");
    commit(ws.root, { ".claude/skills/sync/off-branch-tags.txt": "netrunner-engine v1.0.1 same tree as master's abc123\n" });
    git(ws.root, "push", "-q", "origin", "main");
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /tag v1\.0\.1: not on master \(listed in off-branch-tags\.txt\)/);
  }));

test("status.sh --final fails on local commits, a dirty checkout, or a checkout off its branch; the plain report does not", () =>
  inWorkspace((ws) => {
    const cards = join(ws.root, "netrunner-cards-data");
    commit(cards, { "data/print/printed/hedge-fund.json": "{}\n" });
    write(join(ws.root, "netrunner-comprehensive-rules-data/data/nodes.json"), "[1]\n");
    git(join(ws.root, "netrunner-game"), "switch", "-q", "-c", "claude/x");
    assert.equal(status(ws).code, 0);
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /NOT LEVEL: netrunner-cards-data: local master has 1 commit\(s\) not on origin/);
    assert.match(r.out, /NOT LEVEL: netrunner-comprehensive-rules-data: uncommitted changes in the main checkout/);
    assert.match(r.out, /NOT LEVEL: netrunner-game: main checkout is on claude\/x, not master/);
    assert.match(r.out, /Not level\. \/sync is not finished/);
  }));

test("status.sh --final fails on a branch with no worktree, and leaves a running slice's worktree branch alone", () =>
  inWorkspace((ws) => {
    const engine = join(ws.root, "netrunner-engine");
    git(engine, "branch", "claude/leftover");
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /NOT LEVEL: netrunner-engine: branch claude\/leftover has no worktree/);
    git(engine, "branch", "-D", "claude/leftover");
    // A slice's inner worktree with unmerged work: in use, no warning.
    const slice = join(ws.root, ".claude/worktrees/slice/netrunner-engine");
    git(engine, "worktree", "add", "-q", "-b", "claude/slice", slice);
    commit(slice, { "src/index.ts": "slice work\n" });
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /branch claude\/slice: gone, no, 1 commit\(s\) not in master, in a worktree/);
    assert.match(r.out, /\.claude\/worktrees\/slice\/netrunner-engine: claude\/slice, 0 uncommitted, not in master/);
    assert.doesNotMatch(r.out, /warning: leftover/);
  }));

test("status.sh warns about a leftover inner worktree in a reused worktree folder, without failing", () =>
  inWorkspace((ws) => {
    const engine = join(ws.root, "netrunner-engine");
    const old = join(ws.root, ".claude/worktrees/reused/netrunner-engine");
    git(engine, "worktree", "add", "-q", "-b", "claude/old-slice", old);
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: leftover inner worktree \.claude\/worktrees\/reused\/netrunner-engine \(claude\/old-slice, 0 uncommitted, tip in master\): unless a running slice owns it, git -C netrunner-engine worktree remove /);
    // Its folder deleted by hand: git still lists it until pruned.
    rmSync(old, { recursive: true, force: true });
    const gone = status(ws, ["--final"]);
    assert.match(gone.out, /warning: leftover inner worktree \.claude\/worktrees\/reused\/netrunner-engine \(its folder is gone\): git -C netrunner-engine worktree prune/);
    // Its branch is no running slice's any more.
    assert.equal(gone.code, 1, gone.out);
    assert.match(gone.out, /NOT LEVEL: netrunner-engine: branch claude\/old-slice has no worktree/);
  }));

test("status.sh --final fails on an open claude/* PR with no worktree, not on a Dependabot PR", () =>
  inWorkspace((ws) => {
    write(join(ws.gh, "pr-netrunner-game"), "12\tdependabot/npm/x\tBump x\n");
    assert.equal(status(ws, ["--final"]).code, 0);
    write(join(ws.gh, "pr-netrunner-game"), "12\tdependabot/npm/x\tBump x\n13\tclaude/lost\tA slice nobody merged\n");
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /open PR #13 claude\/lost: A slice nobody merged/);
    assert.match(r.out, /NOT LEVEL: netrunner-game: open PR #13 \(claude\/lost\) has no worktree here/);
    assert.doesNotMatch(r.out, /NOT LEVEL: .*#12/);
  }));

test("status.sh warns, without failing --final, when the Comprehensive Rules have a version newer than the engine's pin", () =>
  inWorkspace((ws) => {
    // The pinned version, an older one and the XX.XX draft: nothing new.
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /the engine's pin 26\.03 is the newest/);
    assert.doesNotMatch(r.out, /warning: .*Comprehensive Rules/);
    crChangelogs(ws, ["25.08", "26.03", "26.09", "27.01", "XX.XX"]);
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: the Comprehensive Rules have a version newer than the engine's pin 26\.03: 26\.09 27\.01\. .*read its changelog/);
  }));

test("status.sh warns when it cannot tell whether the Comprehensive Rules have a new version", () =>
  inWorkspace((ws) => {
    crChangelogs(ws, []);
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /warning: could not compare the engine's CR pin with the versions upstream/);
    write(join(ws.gh, "fail"), "");
    r = status(ws);
    assert.match(r.out, /warning: could not list the Comprehensive Rules' changelogs with gh/);
  }));

test("status.sh --final fails when gh cannot list open PRs", () =>
  inWorkspace((ws) => {
    write(join(ws.gh, "fail"), "");
    const r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /NOT LEVEL: netrunner-game: could not list open PRs with gh/);
  }));

test("status.sh --final fails until play-check --smoke has run on the game's current pins", () =>
  inWorkspace((ws) => {
    const game = join(ws.root, "netrunner-game");
    commit(game, { "data/engine-pin.json": pinJson("v1.0.2") }, "pin engine v1.0.2");
    git(game, "push", "-q", "origin", "master");
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /NOT LEVEL: play-check smoke is due \(last run on engine v1\.0\.0, cards v1\.0\.0, cr v26\.03; the game now pins engine v1\.0\.2/);
    assert.match(r.out, /play-check\.mjs --smoke/);
    smokeStamp(ws.root, { ...PINS, engine: "v1.0.2" }, "crash");
    r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /the last run on engine v1\.0\.2, cards v1\.0\.0, cr v26\.03 ended crash/);
    smokeStamp(ws.root, { ...PINS, engine: "v1.0.2" }, "done");
    assert.equal(status(ws, ["--final"]).code, 0);
  }));

test("status.sh run from a meta worktree reports the main checkout's repos", () =>
  inWorkspace((ws) => {
    const wt = join(ws.root, ".claude/worktrees/session");
    git(ws.root, "worktree", "add", "-q", "-b", "claude/session", wt);
    const r = status(ws, ["--final"], join(wt, ".claude/skills/sync/status.sh"));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, new RegExp(`== netrunner-engine \\(${ws.root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/netrunner-engine, base master\\)`));
    assert.match(r.out, /branch claude\/session: gone, tip in main, 0 commit\(s\) not in main, in a worktree/);
  }));

test("status.sh --final fails while an upstream clone is behind its upstream", () =>
  inWorkspace((ws) => {
    const up = upstreamClone(ws.base, "netrunnerdb-api-server", { "README.md": "x\n" });
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    pushUpstream(up, { "README.md": "y\n" });
    r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /netrunnerdb-api-server: behind 1/);
    assert.match(r.out, /NOT LEVEL: upstream clone netrunnerdb-api-server is not at its upstream/);
  }));

test("status.sh --final fails while the netrunnerdb.com rulings copy is due, and passes once it is fresh", () =>
  inWorkspace((ws) => {
    const copy = join(ws.base, "upstream", "netrunnerdb-rulings");
    const stamp = (daysAgo) =>
      write(
        join(copy, "rulings-page.json"),
        JSON.stringify({ fetched: new Date(Date.now() - daysAgo * 86400000).toISOString().replace(/\.\d+Z$/, "+00:00"), releasedSets: null, titles: {} }),
      );
    stamp(9);
    let r = status(ws, ["--final"]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /netrunnerdb\.com rulings copy: fetched .* \(9 days ago\), more than 7 days; is due/);
    assert.match(r.out, /NOT LEVEL: netrunnerdb\.com rulings copy is due: refresh it \(step 4\)/);
    stamp(1);
    r = status(ws, ["--final"]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /netrunnerdb\.com rulings copy: fetched .* \(1 day ago\); fresh/);
  }));

// ---- upstream_report.py

/** A clone in <base>/upstream/<name> of a bare remote with one commit. */
function upstreamClone(base, name, files) {
  const remotes = join(base, "upstream-remotes");
  const author = join(remotes, `${name}-author`);
  const origin = repo(author, remotes, "main", files);
  git(base, "clone", "-q", origin, join(base, "upstream", name));
  return { author, clone: join(base, "upstream", name) };
}

/** A new upstream commit, fetched (not pulled) into the clone, as status.sh leaves it. */
function pushUpstream(up, files, message = "upstream change") {
  commit(up.author, files, message);
  git(up.author, "push", "-q", "origin", "main");
  git(up.clone, "fetch", "-q", "origin");
}

function report(base, ...args) {
  const r = spawnSync("python3", ["-I", join(here, "upstream_report.py"), join(base, "Netrunner"), ...args], { encoding: "utf8" });
  if (!args.includes("--bogus")) assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  return { code: r.status, out: r.stdout };
}

const EVENTS = '(ns game.cards.events)\n\n(defcard "Sure Gamble"\n  {:on-play {:msg "gain 9"}})\n\n(defcard "Easy Mark"\n  {:on-play {:msg "gain 3"}})\n';
const EVENTS_TEST = "(ns game.cards.events-test)\n\n(deftest sure-gamble-gains\n  (is true))\n\n(deftest hedge-fund-gains\n  (is true))\n";

/** Our cards (Sure Gamble, Hedge Fund) in the grouped layout, or the flat one before cards C2. */
function ourCards(base, { flat = false, pin } = {}) {
  const cards = join(base, "Netrunner/netrunner-cards-data");
  const printed = flat ? "data/printed" : "data/print/printed";
  write(join(cards, printed, "sure-gamble.json"), JSON.stringify({ strippedTitle: "Sure Gamble" }));
  write(join(cards, printed, "hedge-fund.json"), JSON.stringify({ strippedTitle: "Hedge Fund" }));
  if (pin) write(join(cards, flat ? "data/nsg-catalog-pin.json" : "bookkeeping/nsg-catalog-pin.json"), JSON.stringify({ ref: pin }));
}

function inBase(fn) {
  const base = mkdtempSync(join(tmpdir(), "upstream-report-"));
  try {
    fn(base);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

test("upstream_report names our cards whose jinteki definition or test changed, and core rules files", () =>
  inBase((base) => {
    ourCards(base);
    const up = upstreamClone(base, "jinteki-netrunner", {
      "src/clj/game/cards/events.clj": EVENTS,
      "test/clj/game/cards/events_test.clj": EVENTS_TEST,
      "src/clj/game/core/rules.clj": "(ns game.core.rules)\n",
    });
    pushUpstream(up, {
      "src/clj/game/cards/events.clj": EVENTS.replace("gain 9", "gain 9 credits"),
      "test/clj/game/cards/events_test.clj": EVENTS_TEST.replace("(deftest hedge-fund-gains\n  (is true))", "(deftest hedge-fund-gains\n  (is (= 1 1)))"),
      "src/clj/game/core/rules.clj": "(ns game.core.rules)\n(def x 1)\n",
    }, "Fix Sure Gamble");
    pushUpstream(up, { "deps.edn": "{}\n" }, "Bump x (dependabot)");
    const { out } = report(base);
    assert.match(out, /jinteki-netrunner: behind 2/);
    assert.match(out, /1 new non-merge commit\(s\)/);
    assert.match(out, /card definitions changed: 1; card tests changed: 1/);
    assert.match(out, /our cards whose definition changed: 1\n\s+sure-gamble\n/);
    assert.match(out, /our cards whose test changed \(a rules fix can sit in core\): 1\n\s+hedge-fund\n/);
    assert.match(out, /core rules files changed:\n\s+src\/clj\/game\/core\/rules\.clj/);
    assert.match(out, /Fix Sure Gamble/);
    assert.doesNotMatch(out, /dependabot/);
  }));

test("upstream_report says how far the cards repo's catalog pin is behind and which of our cards differ", () =>
  inBase((base) => {
    const up = upstreamClone(base, "netrunner-cards-json", { "v2/cards/sure_gamble.json": "{}\n", "rotations.json": "[]\n" });
    ourCards(base, { pin: git(up.clone, "rev-parse", "HEAD") });
    pushUpstream(up, { "v2/cards/sure_gamble.json": '{"x":1}\n', "v2/cards/not_ours.json": "{}\n", "rotations.json": "[1]\n" });
    const { out } = report(base);
    assert.match(out, /netrunner-cards-json: clone behind 1; catalog pin compared with upstream main/);
    assert.match(out, /pin is 1 commit\(s\) behind upstream main; 3 catalog file\(s\) differ/);
    assert.match(out, /card files: 2, of which ours: 1\n\s+sure-gamble\n/);
    assert.match(out, /other catalog files:\n\s+rotations\.json/);
  }));

test("upstream_report reads the flat cards layout of checkouts before cards C2", () =>
  inBase((base) => {
    const up = upstreamClone(base, "netrunner-cards-json", { "v2/cards/hedge_fund.json": "{}\n" });
    ourCards(base, { flat: true, pin: git(up.clone, "rev-parse", "HEAD") });
    pushUpstream(up, { "v2/cards/hedge_fund.json": '{"x":1}\n' });
    assert.match(report(base).out, /card files: 1, of which ours: 1\n\s+hedge-fund\n/);
  }));

test("upstream_report flags NetrunnerDB deck legality files", () =>
  inBase((base) => {
    ourCards(base);
    const up = upstreamClone(base, "netrunnerdb-api-server", { "README.md": "x\n", "app/models/deck_validator.rb": "x\n" });
    pushUpstream(up, { "README.md": "y\n", "app/models/deck_validator.rb": "y\n" });
    const { out } = report(base);
    assert.match(out, /netrunnerdb-api-server: behind 1\n\s+1 new non-merge commit\(s\), 2 file\(s\) changed\n\s+deck legality or format files changed:\n\s+app\/models\/deck_validator\.rb/);
  }));

test("upstream_report says nothing new for a pulled clone, and --since compares from an older commit", () =>
  inBase((base) => {
    ourCards(base);
    const up = upstreamClone(base, "netrunnerdb-api-server", { "README.md": "x\n" });
    const first = git(up.clone, "rev-parse", "HEAD");
    pushUpstream(up, { "README.md": "y\n" });
    git(up.clone, "pull", "-q", "--ff-only");
    assert.match(report(base).out, /netrunnerdb-api-server: nothing new/);
    assert.match(report(base, "--since", `netrunnerdb-api-server=${first}`).out, /netrunnerdb-api-server: behind 1\n\s+1 new non-merge commit\(s\), 1 file\(s\) changed\n\s+nothing touching deck legality/);
    assert.equal(report(base, "--bogus").code, 2);
  }));

test("upstream_report says so when there is no ../upstream folder", () =>
  inBase((base) => {
    mkdirSync(join(base, "Netrunner"));
    assert.match(report(base).out, /none \(no \.\.\/upstream folder\)/);
  }));
