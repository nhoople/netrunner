// The engine push gate hook: run with `node --test .claude/hooks/`.
// The engine's own scripts/push-gate.mjs decides; it has its tests in the
// engine (tests/repo/push-gate.test.ts). Here a stand-in script refuses any
// commit whose message says "untested" and logs what it was asked about.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { pushedRevs } from "./push-gate.mjs";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "push-gate.mjs");

const STAND_IN = `
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
const rev = process.argv[3];
appendFileSync("asked.log", rev + "\\n");
const msg = execFileSync("git", ["log", "-1", "--format=%s", rev], { encoding: "utf8" });
if (msg.includes("untested")) { console.log("No push gate run has passed at " + rev + "."); process.exit(1); }
console.log("ok");
`;

function repo(name = "netrunner-engine", { script = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "push-gate-hook-"));
  const g = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=test@example.com", ...args], { stdio: "ignore" });
  g("init", "-q", "-b", "master");
  g("remote", "add", "origin", `https://github.com/nhoople/${name}.git`);
  writeFileSync(join(dir, ".gitignore"), "asked.log\n");
  if (script) {
    mkdirSync(join(dir, "scripts"));
    writeFileSync(join(dir, "scripts/push-gate.mjs"), STAND_IN);
  }
  g("add", "-A");
  g("commit", "-qm", "base");
  g("tag", "v1.0.0");
  const commit = (message) => { writeFileSync(join(dir, "f"), message); g("add", "-A"); g("commit", "-qm", message); };
  const asked = () => { try { return readFileSync(join(dir, "asked.log"), "utf8").split("\n").filter(Boolean); } catch { return []; } };
  return { dir, g, commit, asked };
}

function run(command, cwd) {
  const input = { session_id: "s", tool_name: "Bash", tool_input: { command }, cwd };
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
}

test("refuses an engine push the gate refuses, passing on its reason", () => {
  const { dir, g, commit } = repo();
  g("checkout", "-qb", "claude/x");
  commit("untested change");
  const out = run("git push -u origin claude/x", dir);
  assert.equal(out?.permissionDecision, "deny");
  assert.match(out.permissionDecisionReason, /Blocked this engine push/);
  assert.match(out.permissionDecisionReason, /claude\/x: No push gate run has passed at claude\/x\./);
});

test("allows an engine push the gate allows", () => {
  const { dir, commit, asked } = repo();
  commit("tested change");
  assert.equal(run("git push", dir), null);
  assert.deepEqual(asked(), ["HEAD"]);
});

test("checks the source of each refspec, from cd or -C", () => {
  const { dir, g, commit, asked } = repo();
  commit("tested change");
  g("branch", "good");
  commit("untested change");
  const parent = dirname(dir);
  const name = dir.slice(parent.length + 1);
  assert.equal(run(`cd ${name} && git push --force-with-lease origin +good:claude/x`, parent), null);
  assert.equal(run(`git -C ${name} push origin good`, parent), null);
  assert.deepEqual(asked(), ["good", "good"]);
  assert.equal(run(`git -C ${name} push origin good HEAD:claude/y`, parent)?.permissionDecision, "deny");
});

test("leaves tag pushes, deletes, other repos and branches without the script alone", () => {
  const { dir, commit, asked } = repo();
  commit("untested change");
  assert.equal(run("git push origin v1.0.0", dir), null);
  assert.equal(run("git push origin refs/tags/v1.0.0", dir), null);
  assert.equal(run("git push --tags", dir), null);
  assert.equal(run("git push origin --delete claude/x", dir), null);
  assert.equal(run("git push origin :claude/x", dir), null);
  assert.equal(run("git status", dir), null);
  assert.deepEqual(asked(), []);
  assert.equal(run("git push --follow-tags", dir)?.permissionDecision, "deny");

  const game = repo("netrunner-game");
  game.commit("untested change");
  assert.equal(run("git push", game.dir), null);

  const old = repo("netrunner-engine", { script: false });
  old.commit("untested change");
  assert.equal(run("git push", old.dir), null);
});

test("reads the pushed revisions past options that take a value", () => {
  const { dir } = repo();
  assert.deepEqual(pushedRevs(["-o", "ci.skip", "origin", "claude/x"], dir), ["claude/x"]);
  assert.deepEqual(pushedRevs(["--repo", "origin"], dir), ["HEAD"]);
  assert.deepEqual(pushedRevs(["-u", "origin"], dir), ["HEAD"]);
});
