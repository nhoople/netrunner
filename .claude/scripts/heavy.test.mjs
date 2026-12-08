// Tests for heavy.sh: one heavy job at a time on this machine.
// Run: node --test .claude/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "heavy.sh");

function run(args, env) {
  return new Promise((done) => {
    const p = spawn("bash", [script, ...args], { env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ code, out, end: Date.now() }));
  });
}

// Each job writes its start and end times; returns [start, end] per job.
const job = (log, name) => ["--label", name, "--", "bash", "-c", `echo "${name} start $(date +%s%N)" >> ${log}; sleep 1; echo "${name} end $(date +%s%N)" >> ${log}`];
function spans(log) {
  const lines = spawnSync("cat", [log], { encoding: "utf8" }).stdout.trim().split("\n");
  const at = (name, what) => Number(lines.find((l) => l.startsWith(`${name} ${what}`)).split(" ")[2]);
  return (name) => [at(name, "start"), at(name, "end")];
}

test("runs a second heavy job only after the first ends, and says what it waits for", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const env = { HEAVY_LOCK_DIR: dir, NETRUNNER_HEAVY_JOBS: "1" };
    const log = join(dir, "log");
    const first = run(job(log, "a"), env);
    // Start b only once a holds the slot (heavy.sh writes slot-0.info then).
    while (!existsSync(join(dir, "slot-0.info"))) await new Promise((r) => setTimeout(r, 20));
    const second = await run(job(log, "b"), env);
    await first;
    const span = spans(log);
    assert.ok(span("b")[0] >= span("a")[1], "b started before a ended");
    assert.match(second.out, /waiting for a heavy-job slot \(1 on this machine\) for: b/);
    assert.match(second.out, /slot 0: a, pid \d+/);
    assert.match(second.out, /got slot 0 after/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with two slots, two heavy jobs run at once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const env = { HEAVY_LOCK_DIR: dir, NETRUNNER_HEAVY_JOBS: "2" };
    const log = join(dir, "log");
    await Promise.all([run(job(log, "a"), env), run(job(log, "b"), env)]);
    const span = spans(log);
    assert.ok(span("b")[0] < span("a")[1] && span("a")[0] < span("b")[1], "the two jobs did not overlap");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("passes the job's exit code through and frees the slot when the job fails", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const env = { HEAVY_LOCK_DIR: dir };
    assert.equal((await run(["--", "bash", "-c", "exit 3"], env)).code, 3);
    const next = await run(["--", "true"], env);
    assert.equal(next.code, 0);
    assert.doesNotMatch(next.out, /waiting/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
