// The heavy-job nudge: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "heavy-nudge.mjs");
const META = "/w/meta";
const ENGINE = "/w/meta/netrunner-engine";
const GAME = "/w/meta/netrunner-game";

function run(command, { cwd = ENGINE, tool = "Bash", background } = {}) {
  const input = { session_id: "s", tool_name: tool, tool_input: { command, run_in_background: background }, cwd };
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  if (!r.stdout) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, "deny");
  return out.permissionDecisionReason;
}

test("a full suite run directly is refused and pointed at heavy.sh", () => {
  for (const cmd of [
    "npm test",
    "npm run test",
    "npm t",
    "npm test -- --reporter=dot",
    "npm test -- -t 'End of the Line'",
    "npx vitest run",
    "npx vitest",
    "npm run format && npm run lint && npm run typecheck && npm test",
    "CI=1 npm test 2>&1 | tail -20",
    "npx vitest run > /tmp/suite.log",
    "time npm test",
    "timeout 900 npm test",
    "npm --loglevel warn test",
    "./node_modules/.bin/vitest run",
  ]) {
    assert.match(run(cmd) ?? "", /runs the full test suite directly.*heavy\.sh -- <command>.*run_in_background/, cmd);
  }
  // From the meta worktree, into an inner repo.
  assert.match(run("cd netrunner-engine && npm test", { cwd: META }) ?? "", /full test suite/);
  assert.match(run("npm --prefix netrunner-engine test", { cwd: META }) ?? "", /full test suite/);
  // Background runs pile up just the same.
  assert.match(run("npm test", { background: true }) ?? "", /full test suite/);
  assert.match(run("bash .claude/scripts/watch.sh -- npm test", { cwd: META, background: true }) ?? "", /full test suite/);
  assert.match(run("bash -c 'npm run lint && npm test'") ?? "", /full test suite/);
});

test("an engine test run that names several folders is refused and pointed at heavy.sh", () => {
  for (const cmd of [
    "npx vitest run tests/state/run tests/state/rez",
    "npx vitest run tests/state/run/ ./tests/state/rez/",
    "npm test -- tests/effects tests/packs",
    "npm test tests/effects tests/packs 2>&1 | tail -5",
    // Fewer workers, a name filter or a file beside them do not make it light.
    "npx vitest run --maxWorkers=7 tests/effects tests/packs tests/printed >$O/b.log 2>&1",
    "npx vitest run tests/effects tests/packs -t 'End of the Line'",
    "npx vitest run tests/effects tests/state/rez/rez.test.ts tests/packs",
  ]) {
    assert.match(run(cmd) ?? "", /runs a batch of several test folders directly.*heavy\.sh -- <command>/, cmd);
    assert.equal(run(`bash ../.claude/scripts/heavy.sh -- ${cmd}`), null, cmd);
  }
  assert.match(run("cd netrunner-engine && npx vitest run tests/effects tests/packs", { cwd: META }) ?? "", /several test folders/);
});

test("an engine test run that names files, with one folder at most, passes", () => {
  for (const cmd of [
    "npx vitest run tests/state/run",
    "npx vitest run tests/state/run tests/state/run/",
    "npx vitest run tests/state/rez/rez.test.ts tests/state/run/run.test.ts tests/packs/elevation.test.ts",
    "npx vitest run tests/state/run tests/packs/elevation.test.ts tests/printed/sweep.test.ts",
    "npx vitest run rez hippo",
    "npx vitest run --root /tmp/scratch/st --outputFile /tmp/scratch/out tests/state/run",
    "npx vitest run tests/state/run > /tmp/scratch/log 2>&1",
  ]) {
    assert.equal(run(cmd), null, cmd);
  }
});

test("an engine test run that names tests or tests/state is refused, and a folder inside it passes", () => {
  const cases = {
    "npx vitest run tests": /full test suite/,
    "npm test -- tests/": /full test suite/,
    "npx vitest run .": /full test suite/,
    "npx vitest run ./": /full test suite/,
    "npx vitest run /w/meta/netrunner-engine-costs/tests": /full test suite/,
    "npx vitest run tests/state": /`tests\/state` \(two thirds/,
    "npx vitest run ./tests/state/ --maxWorkers=4 2>&1 | tail -5": /`tests\/state` \(two thirds/,
    "npm test -- tests/effects/x.test.ts tests/state": /`tests\/state` \(two thirds/,
    "npx vitest run state": /`tests\/state` \(two thirds/,
    "npx vitest run --root . tests/state": /`tests\/state` \(two thirds/,
  };
  for (const [cmd, what] of Object.entries(cases)) {
    assert.match(run(cmd) ?? "", what, cmd);
    assert.equal(run(`bash ../.claude/scripts/heavy.sh -- ${cmd}`), null, cmd);
  }
  for (const cmd of [
    "npx vitest run tests/state/run",
    "npx vitest run tests/state/procedure-write-guard.test.ts",
    "npx vitest run tests/effects",
    "npx vitest run --root /tmp/scratch .",
    "npx vitest run --root /tmp/scratch state",
    "npx vitest run /tmp/scratch/tests",
  ]) {
    assert.equal(run(cmd), null, cmd);
  }
});

test("the game's npm test is refused even with one file, since its script runs every file", () => {
  assert.match(run("npm test", { cwd: GAME }) ?? "", /game's full test suite/);
  assert.match(run("npm test -- tests/match/match.test.ts", { cwd: GAME }) ?? "", /game's full test suite/);
  assert.match(run("cd netrunner-game && npm test", { cwd: META }) ?? "", /game's full test suite/);
  assert.match(run('npx tsx --test "tests/**/*.test.ts"', { cwd: GAME }) ?? "", /full test suite/);
});

test("the fuzz, playouts, full games, jnet, browser tests and mutation runs are refused", () => {
  const cases = {
    "npm run fuzz:visibility": /visibility fuzz/,
    "npm run fuzz:visibility -- --seeds 75": /visibility fuzz/,
    "npx tsx scripts/visibility-fuzz.ts --seeds 10": /visibility fuzz/,
    "npm run playouts:full -- --seeds 1800": /full-game run/,
    "tsx scripts/full-games.ts": /full-game run/,
    "cd scripts && npx tsx full-games.ts": /full-game run/,
    "npm run playouts:nightly -- --formats startup_meta": /200-seed playouts/,
    "npm run playouts -- --seeds 2 --write": /seeded playouts/,
    "npm run test:jnet": /jnet suite/,
    "npm run test:browser": /browser tests/,
    "node scripts/push-gate.mjs": /engine push gate/,
    "cd netrunner-engine && node ./scripts/push-gate.mjs": /engine push gate/,
    "npx tsx scripts/update-ability-fire.ts >/dev/null 2>&1; git status --short": /ability fire rebuild/,
    "npx tsx scripts/update-ability-fire.ts --playouts-only": /ability fire rebuild/,
    "npx tsx scripts/field-check.ts": /field check/,
    "npx tsx scripts/field-check.ts --files src/a.ts 2>&1 | tail -40": /field check/,
    "npm run mutate:swap": /Never run Stryker/,
    "npx stryker run stryker/swap.config.mjs": /Never run Stryker/,
  };
  for (const [cmd, what] of Object.entries(cases)) assert.match(run(cmd) ?? "", what, cmd);
});

test("a local Stryker run is refused even through heavy.sh, and pointed at CI", () => {
  for (const cmd of [
    "npx stryker run stryker/pr.config.mjs",
    "stryker run",
    "node node_modules/.bin/stryker run",
    "npm run mutate:pr",
    "bash ../.claude/scripts/heavy.sh -- npx stryker run stryker/baseline.config.mjs",
    "bash ../.claude/scripts/heavy.sh --label mutation -- npm run mutate:pr",
    "bash ../.claude/scripts/heavy.sh -- bash -c 'npm run build && npx stryker run'",
    "bash .claude/scripts/watch.sh -- bash .claude/scripts/heavy.sh -- npm run mutate:swap",
  ]) {
    const reason = run(cmd) ?? "";
    assert.match(reason, /Never run Stryker or a `mutate:` script locally, not even through heavy\.sh/, cmd);
    assert.match(reason, /gh workflow run ci\.yml --ref <branch> -f mutation_scope=/, cmd);
    assert.doesNotMatch(reason, /heavy\.sh -- <command>/, cmd);
  }
  // Reading Stryker's files or its docs is no run.
  for (const cmd of ["cat stryker/pr.config.mjs", "grep -rn stryker docs/", "node stryker/pr-plan.mjs"]) {
    assert.equal(run(cmd), null, cmd);
  }
});

test("a vitest run that searches the whole disk is refused, even through heavy.sh, and shown the working command", () => {
  for (const cmd of [
    "npx vitest run --root / /tmp/scratch/probe.test.ts",
    "npx vitest run --root=/ /tmp/scratch/probe.test.ts",
    "npx vitest run -r / /tmp/scratch/probe.test.ts",
    "npx vitest run /tmp/scratch/probe.test.ts --root / --silent=false",
    "npx vitest run --root ../../../.. /tmp/scratch/probe.test.ts",
    "npx vitest run --dir / probe",
    // A relative --dir starts from the folder the command runs in, not from --root.
    "npx vitest run --root /tmp/scratch/deep/er --dir ../../.. probe",
    "npx vitest run --root /",
    "ENG=$PWD timeout 300 npx vitest run --root / /tmp/scratch/dump.test.ts 2>&1 | tail -60",
    "cd / && npx vitest run /tmp/scratch/probe.test.ts",
    "./node_modules/.bin/vitest run --root / /tmp/scratch/probe.test.ts",
    "npm test -- --root / /tmp/scratch/probe.test.ts",
    "bash ../.claude/scripts/heavy.sh -- npx vitest run --root / /tmp/scratch/probe.test.ts",
    "bash ../.claude/scripts/heavy.sh -- bash -c 'npm run lint && npx vitest run --root / probe'",
  ]) {
    const reason = run(cmd) ?? "";
    assert.match(reason, /searches the whole disk/, cmd);
    assert.match(reason, /npx vitest run --root <the test file's folder> <the test file's name>/, cmd);
    assert.doesNotMatch(reason, /heavy\.sh -- <command>/, cmd);
  }
  // A narrower root, or a narrower --dir under it, is one light test file.
  for (const cmd of [
    "npx vitest run --root /tmp/scratch probe",
    "npx vitest run --root=/tmp/scratch probe.test.ts --silent=false",
    "cd /tmp/scratch && npx vitest run probe",
    "npx vitest run --root / --dir /tmp/scratch probe",
    "npx vitest run --root / --dir . tests/api/x.test.ts",
    "grep -rn 'vitest run --root /' docs",
  ]) {
    assert.equal(run(cmd), null, cmd);
  }
});

test("passes a heavy job that goes through heavy.sh, one engine test file or folder, and other commands", () => {
  for (const cmd of [
    "bash .claude/scripts/heavy.sh -- npm test",
    "bash ../.claude/scripts/heavy.sh --label 'engine suite' -- npm test",
    "bash .claude/scripts/watch.sh -- bash .claude/scripts/heavy.sh -- npm test",
    "bash ../.claude/scripts/heavy.sh -- bash -c 'npm run lint && npm test'",
    "bash ../.claude/scripts/heavy.sh --label 'engine push gate' -- node scripts/push-gate.mjs",
    "node scripts/push-gate.mjs --check",
    "node scripts/push-gate.mjs --check HEAD~1",
    "npx tsx scripts/update-ability-fire.ts --from /tmp/fire",
    "bash ../.claude/scripts/heavy.sh -- npx tsx scripts/update-ability-fire.ts --allow-new",
    "bash ../.claude/scripts/heavy.sh --label 'field check' -- npx tsx scripts/field-check.ts",
    "cat scripts/field-check.ts",
    "node .claude/hooks/push-gate.mjs < input.json",
    "npm test -- tests/state/rez/rez.test.ts",
    "npm test -- tests/helpers/",
    "npm test tests/state/rez/rez.test.ts",
    "npm run test tests/api/",
    "npm test -- tests/state/rez/rez.test.ts 2>&1 | tail -5",
    "npx vitest run tests/effects/kind-coverage.test.ts",
    "npx vitest run --config vitest.config.ts tests/api/",
    "npm run lint",
    "npm run typecheck:tests",
    "npm install",
    "node --test .claude/hooks/",
    'node --test ".claude/**/*.test.mjs"',
    "npx tsx --test tests/match/match.test.ts",
    "git commit -m 'npm test passes'",
    "echo npm test",
    "grep -rn 'playouts:full' docs",
  ]) {
    assert.equal(run(cmd), null, cmd);
  }
  assert.equal(run("npm test", { tool: "Grep" }), null);
  assert.equal(run("bash .claude/scripts/watch.sh pr engine 12", { cwd: META, background: true }), null);
});
