// The commit nudge: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "commit-nudge.mjs");
const TEST_NOTE = /stages no test file.*add or update a test/;
const CR_NOTE = /has not run the cr-checker agent/;

// A repo whose origin is the given GitHub repository, with one base commit.
function repo(name) {
  const dir = mkdtempSync(join(tmpdir(), "commit-nudge-"));
  const g = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=test@example.com", ...args], { stdio: "ignore" });
  g("init", "-q", "-b", "master");
  g("remote", "add", "origin", `https://github.com/nhoople/${name}.git`);
  writeFileSync(join(dir, "README.md"), "base\n");
  g("add", "-A");
  g("commit", "-qm", "base");
  const write = (file, text = "x\n") => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  };
  const stage = (...files) => { for (const f of files) write(f); g("add", ...files); };
  return { dir, write, stage };
}

// A transcript in which the session ran the cr-checker agent (or not).
function transcript(ranCrChecker) {
  const file = join(mkdtempSync(join(tmpdir(), "commit-nudge-t-")), "t.jsonl");
  const agent = ranCrChecker ? "cr-checker" : "Explore";
  writeFileSync(file, `${JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Agent", input: { subagent_type: agent, prompt: "check" } }] } })}\n`);
  return file;
}

function run(command, cwd, { tool = "Bash", transcriptPath } = {}) {
  const input = { session_id: "s", tool_name: tool, tool_input: { command }, cwd, transcript_path: transcriptPath };
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null;
}

test("an engine commit of source with no test is nudged to add a test and run cr-checker", () => {
  const { dir, stage } = repo("netrunner-engine");
  stage("src/rules/run.ts");
  const msg = run("git commit -m x", dir, { transcriptPath: transcript(false) });
  assert.match(msg ?? "", TEST_NOTE);
  assert.match(msg, /Engine: a test under tests\//);
  assert.match(msg, CR_NOTE);
});

test("an engine commit with a test but no cr-checker run is nudged about cr-checker only", () => {
  const { dir, stage } = repo("netrunner-engine");
  stage("src/rules/run.ts", "tests/rules/run.test.ts");
  const msg = run("git commit -m x", dir, { transcriptPath: transcript(false) });
  assert.match(msg ?? "", CR_NOTE);
  assert.doesNotMatch(msg, TEST_NOTE);
  // No transcript at all counts as not having run it.
  assert.match(run("git commit -m x", dir) ?? "", CR_NOTE);
});

test("an engine commit with a test, after cr-checker ran, is quiet", () => {
  const { dir, stage } = repo("netrunner-engine");
  stage("src/rules/run.ts", "tests/rules/run.test.ts");
  assert.equal(run("git commit -m x", dir, { transcriptPath: transcript(true) }), null);
});

test("an engine commit with no test is still nudged about the test after cr-checker ran", () => {
  const { dir, stage } = repo("netrunner-engine");
  stage("src/rules/run.ts");
  const msg = run("git commit -m x", dir, { transcriptPath: transcript(true) });
  assert.match(msg ?? "", TEST_NOTE);
  assert.doesNotMatch(msg, CR_NOTE);
});

test("a game commit of source with no test is nudged to add a test, never about cr-checker", () => {
  const { dir, stage } = repo("netrunner-game");
  stage("src/match/match.ts");
  const msg = run("git commit -m x", dir, { transcriptPath: transcript(false) });
  assert.match(msg ?? "", TEST_NOTE);
  assert.match(msg, /A game test does not cover an engine rules change/);
  assert.doesNotMatch(msg, CR_NOTE);
  stage("tests/match/match.test.ts");
  assert.equal(run("git commit -m x", dir, { transcriptPath: transcript(false) }), null);
});

test("finds the repo from git -C, a cd before the commit, or the session's folder", () => {
  const { dir, stage } = repo("netrunner-game");
  stage("src/match/match.ts");
  const elsewhere = mkdtempSync(join(tmpdir(), "commit-nudge-cwd-"));
  assert.match(run(`git -C "${dir}" commit -m x`, elsewhere) ?? "", TEST_NOTE);
  assert.match(run(`cd "${dir}" && git commit -m x`, elsewhere) ?? "", TEST_NOTE);
  assert.match(run("git commit -m x", dir) ?? "", TEST_NOTE);
  assert.equal(run("git commit -m x", elsewhere), null);
});

test("counts unstaged and untracked files when the command adds them or commits with -a", () => {
  const { dir, write } = repo("netrunner-game");
  write("src/match/match.ts");
  assert.equal(run("git commit -m x", dir), null, "nothing staged");
  assert.match(run("git add -A && git commit -m x", dir) ?? "", TEST_NOTE);
  assert.match(run("git commit -am x", dir) ?? "", TEST_NOTE);
  assert.match(run("git commit --all -m x", dir) ?? "", TEST_NOTE);
});

test("stays quiet for commits outside src/, other repositories, other commands and other tools", () => {
  const engine = repo("netrunner-engine");
  engine.stage("docs/notes.md", "tests/rules/run.test.ts", "scripts/playouts.ts");
  assert.equal(run("git commit -m x", engine.dir), null);

  const cards = repo("netrunner-cards-data");
  cards.stage("src/build.py");
  assert.equal(run("git commit -m x", cards.dir), null);
  const fork = repo("netrunner-engine-fork");
  fork.stage("src/x.ts");
  assert.equal(run("git commit -m x", fork.dir), null);

  const game = repo("netrunner-game");
  game.stage("src/match/match.ts");
  assert.equal(run("git status && git diff --cached", game.dir), null);
  assert.equal(run("git log --oneline", game.dir), null);
  assert.equal(run("git commit -m x", game.dir, { tool: "Grep" }), null);
});
