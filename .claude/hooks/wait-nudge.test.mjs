// The wait nudge: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "wait-nudge.mjs");
// The hook counts nudges per session in the temp folder: give it its own.
const TMP = mkdtempSync(join(tmpdir(), "wait-nudge-"));
let sessions = 0;

function run(command, { session = `s${++sessions}`, tool = "Bash", background } = {}) {
  const input = { session_id: session, tool_name: tool, tool_input: { command, run_in_background: background }, cwd: "/w" };
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: "utf8", env: { ...process.env, TMPDIR: TMP } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null;
}

test("a foreground sleep of 5 seconds or more is nudged toward background runs and Monitor", () => {
  for (const cmd of ["sleep 10", "npm run build; sleep 5", "sleep 1m && ls", "for i in 1 2; do sleep 30; done"]) {
    assert.match(run(cmd) ?? "", /waits with sleep in the foreground.*run_in_background.*Monitor/, cmd);
  }
});

test("waiting on CI is nudged toward ccd_pr and a background gh run watch", () => {
  for (const cmd of ["gh run watch 123", "gh run watch 123 --exit-status", "sleep 15; gh run list --limit 1", "sleep 20 && gh pr checks 7"]) {
    assert.match(run(cmd) ?? "", /waits on CI in the foreground.*ccd_pr.*gh run watch <id> --exit-status/, cmd);
  }
});

test("stays quiet for short sleeps, plain CI reads, background runs and other tools", () => {
  assert.equal(run("sleep 2"), null);
  assert.equal(run("sleep 4.5; ls"), null);
  assert.equal(run("gh run list --limit 3"), null);
  assert.equal(run("gh pr checks 7"), null);
  assert.equal(run("echo sleep 30"), null);
  assert.equal(run("sleep 60", { background: true }), null);
  assert.equal(run("gh run watch 123", { background: true }), null);
  assert.equal(run("sleep 60", { tool: "Grep" }), null);
});

test("nudges on the first wait of a session, then every fifth", () => {
  const nudged = Array.from({ length: 11 }, () => run("sleep 30", { session: "cadence" }) !== null);
  assert.deepEqual(nudged, [true, false, false, false, false, true, false, false, false, false, true]);
  // Another session keeps its own count.
  assert.notEqual(run("sleep 30", { session: "other" }), null);
});
