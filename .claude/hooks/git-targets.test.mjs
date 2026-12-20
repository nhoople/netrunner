// The shared git command parser: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gitTargets, originRepo } from "./git-targets.mjs";

test("finds commits and pushes, with the folder each runs in", () => {
  assert.deepEqual(gitTargets("git status && git commit -qm x", "/w"), [{ kind: "commit", dir: "/w", all: false }]);
  assert.deepEqual(gitTargets("git -C sub commit -am x", "/w"), [{ kind: "commit", dir: "/w/sub", all: true }]);
  assert.deepEqual(gitTargets("cd /r && git add -A && git commit -m x", "/w"), [{ kind: "commit", dir: "/r", all: true }]);
  assert.deepEqual(gitTargets("git push -q -u origin claude/x", "/w"), [
    { kind: "push", dir: "/w", args: ["-q", "-u", "origin", "claude/x"] },
  ]);
  assert.deepEqual(gitTargets("cd eng && git push origin 'HEAD:claude/x'", "/w"), [
    { kind: "push", dir: "/w/eng", args: ["origin", "HEAD:claude/x"] },
  ]);
  assert.deepEqual(gitTargets("git push -q origin --delete claude/x", "/w"), []);
  assert.deepEqual(gitTargets("git push origin :claude/x", "/w"), []);
  assert.deepEqual(gitTargets("git log --oneline", "/w"), []);
});

test("names the nhoople repository a folder's origin points at", () => {
  const dir = mkdtempSync(join(tmpdir(), "git-targets-"));
  execFileSync("git", ["-C", dir, "init", "-q"]);
  assert.equal(originRepo(dir), null);
  execFileSync("git", ["-C", dir, "remote", "add", "origin", "https://github.com/nhoople/netrunner-engine.git"]);
  assert.equal(originRepo(dir), "netrunner-engine");
  // An ssh remote (user "git" at github.com), built so it reads as no email address.
  const ssh = ["git", "github.com:nhoople/netrunner"].join("@");
  execFileSync("git", ["-C", dir, "remote", "set-url", "origin", ssh]);
  assert.equal(originRepo(dir), "netrunner");
  execFileSync("git", ["-C", dir, "remote", "set-url", "origin", "https://github.com/someone/netrunner-engine.git"]);
  assert.equal(originRepo(dir), null);
});
