// Tests for heavy.sh: one heavy job at a time on this machine.
// Run: node --test .claude/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "heavy.sh");

function run(args, env) {
  return new Promise((done) => {
    const p = spawn("bash", [script, ...args], { env: { ...process.env, ...env } });
    let out = "";
    let stdout = "";
    p.stdout.on("data", (d) => ((out += d), (stdout += d)));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ code, out, stdout, end: Date.now() }));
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

// A made-up /sys and /proc: 60 C, 8 GB free, 5 s throttled since boot.
function machine(dir) {
  const root = join(dir, "machine");
  const hwmon = join(root, "sys/class/hwmon/hwmon3");
  const cpu = join(root, "sys/devices/system/cpu/cpu0/thermal_throttle");
  for (const d of [hwmon, cpu, join(root, "proc")]) mkdirSync(d, { recursive: true });
  const files = {
    temp: join(hwmon, "temp1_input"),
    mem: join(root, "proc/meminfo"),
    throttle: join(cpu, "package_throttle_total_time_ms"),
  };
  writeFileSync(join(hwmon, "name"), "coretemp\n");
  writeFileSync(files.temp, "60000\n");
  writeFileSync(files.mem, "MemTotal: 16777216 kB\nMemAvailable: 8388608 kB\n");
  writeFileSync(files.throttle, "5000\n");
  return { root, ...files };
}

test("ends with the hottest, the lowest free memory and the throttling during the job, on stderr", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const m = machine(dir);
    // Readings come at 0, 2 and 4 s: cool, then hot and short of memory, then cool again.
    const busy = `sleep 0.5; echo 97000 > ${m.temp}; echo "MemAvailable: 1048576 kB" > ${m.mem}; sleep 2.5;` +
      ` echo 7500 > ${m.throttle}; echo 50000 > ${m.temp}; echo "MemAvailable: 8388608 kB" > ${m.mem}; sleep 1.5; echo result; exit 3`;
    const r = await run(["--label", "suite", "--", "bash", "-c", busy], { HEAVY_LOCK_DIR: dir, HEAVY_SYS_ROOT: m.root });
    assert.equal(r.code, 3);
    assert.match(r.out, /^heavy\.sh: suite ended, CPU at most 97 C, at least 1\.0 GB memory free, throttled for 2\.5 s$/m);
    assert.equal(r.stdout, "result\n");
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith("slot-")), ["slot-0.lock"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("says so when the CPU was not throttled, and prints nothing on a machine it cannot read", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const cool = await run(["--label", "suite", "--", "true"], { HEAVY_LOCK_DIR: dir, HEAVY_SYS_ROOT: machine(dir).root });
    assert.equal(cool.out, "heavy.sh: suite ended, CPU at most 60 C, at least 8.0 GB memory free, no throttling\n");
    const blind = await run(["--", "echo", "hi"], { HEAVY_LOCK_DIR: dir, HEAVY_SYS_ROOT: join(dir, "nothing") });
    assert.equal(blind.code, 0);
    assert.equal(blind.out, "hi\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("frees the slot at once when heavy.sh and its job are killed, reading the machine or not", async () => {
  const dir = mkdtempSync(join(tmpdir(), "heavy-"));
  try {
    const p = spawn("bash", [script, "--", "sleep", "30"], { env: { ...process.env, HEAVY_LOCK_DIR: dir }, stdio: "ignore" });
    while (!existsSync(join(dir, "slot-0.stats"))) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 300));
    const job = spawnSync("pgrep", ["-P", String(p.pid), "-x", "sleep"], { encoding: "utf8" }).stdout.trim();
    const gone = new Promise((r) => p.on("exit", r));
    p.kill("SIGKILL");
    process.kill(Number(job), "SIGKILL");
    await gone;
    const free = spawnSync("flock", ["-n", join(dir, "slot-0.lock"), "true"]);
    assert.equal(free.status, 0, "something still holds the slot");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
