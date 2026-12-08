// Tests for watch.sh: it exits only once what it watches has finished, and
// always ends with a WATCH: line, so a session that started it in the
// background is woken with the result.
// Run: node --test .claude/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeGh } from "./fake-gh.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "watch.sh");
const fast = { WATCH_POLL_SECONDS: "0.1", WATCH_SETTLE_SECONDS: "0" };

function watch(args, env = process.env) {
  const r = spawnSync("bash", [script, ...args], { encoding: "utf8", env: { ...env, ...fast } });
  const out = `${r.stdout}${r.stderr}`;
  return { code: r.status, out, last: out.trim().split("\n").at(-1) };
}

test("a failing job ends with WATCH: FAIL and its exit code, so the session wakes on a failure", () => {
  const r = watch(["--", "bash", "-c", "echo running; exit 3"]);
  assert.equal(r.code, 1);
  assert.match(r.out, /running/);
  assert.match(r.last, /^WATCH: FAIL exit 3 after 0 min: bash -c/);
});

test("a passing job ends with WATCH: PASS", () => {
  const r = watch(["--", "true"]);
  assert.equal(r.code, 0);
  assert.match(r.last, /^WATCH: PASS exit 0/);
});

const checks = (list) => JSON.stringify(list.map(([name, bucket]) => ({ name, bucket, link: `https://ci/${name}` })));

test("waits through no checks yet, then a required check that starts late, before it passes", () => {
  const gh = fakeGh([
    { match: "pr view 7 .*baseRefName", out: "master\n" },
    { match: "rules/branches/master", out: "test\npr-body\n" },
    { match: "pr view 7 .*state", out: "OPEN\n" },
    {
      match: "pr checks 7",
      // gh exits non-zero with no checks and while checks run.
      out: ["", checks([["pr-body", "pass"]]), checks([["pr-body", "pass"], ["test", "pending"]]), checks([["pr-body", "pass"], ["test", "pass"]])],
      code: [1, 0, 8, 0],
    },
  ]);
  try {
    const r = watch(["pr", "engine", "7"], gh.env);
    assert.equal(r.code, 0, r.out);
    assert.match(r.last, /^WATCH: PASS nhoople\/netrunner-engine#7: 2 checks passed \(pr-body, test\)/);
    const polls = readFileSync(join(gh.dir, "calls.log"), "utf8").split("\n").filter((l) => l.startsWith("pr checks 7")).length;
    assert.ok(polls >= 4, `stopped after ${polls} polls`);
  } finally {
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("ends with WATCH: FAIL naming the failed check and its link", () => {
  const gh = fakeGh([
    { match: "pr view 7 .*baseRefName", out: "main\n" },
    { match: "rules/branches/main", out: "pr-body\n" },
    { match: "pr view 7 .*state", out: "OPEN\n" },
    { match: "pr checks 7", out: checks([["pr-body", "fail"], ["hook-check", "pass"]]), code: 1 },
  ]);
  try {
    const r = watch(["pr", "meta", "7"], gh.env);
    assert.equal(r.code, 1, r.out);
    assert.match(r.last, /^WATCH: FAIL nhoople\/netrunner#7: failed: pr-body https:\/\/ci\/pr-body/);
  } finally {
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("a run that gh run watch leaves early is watched until it completes", () => {
  const gh = fakeGh([
    { match: "run watch 99", out: "", code: 1 },
    { match: "run view 99", out: ["in_progress null\n", "completed failure\n"] },
  ]);
  try {
    const r = watch(["run", "game", "99"], gh.env);
    assert.equal(r.code, 1, r.out);
    assert.match(r.last, /^WATCH: FAIL run 99 in nhoople\/netrunner-game: failure/);
  } finally {
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("a timeout still ends with a WATCH: line", () => {
  const gh = fakeGh([
    { match: "pr view 7 .*baseRefName", out: "master\n" },
    { match: "rules/branches", out: "" },
    { match: "pr view 7 .*state", out: "OPEN\n" },
    { match: "pr checks 7", out: checks([["test", "pending"]]), code: 8 },
  ]);
  try {
    const r = watch(["pr", "game", "7"], { ...gh.env, WATCH_MAX_MINUTES: "0" });
    assert.equal(r.code, 2, r.out);
    assert.match(r.last, /^WATCH: TIMEOUT nhoople\/netrunner-game#7/);
  } finally {
    rmSync(gh.dir, { recursive: true, force: true });
  }
});
