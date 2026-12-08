// Tests for slice-setup.sh on throwaway git repos: a workspace with a meta
// repo and an engine clone, a meta worktree, and a leftover engine worktree
// inside it from an earlier slice.
// Run: node --test .claude/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeGh } from "./fake-gh.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "slice-setup.sh");

function git(cwd, ...args) {
  const r = spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=master", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

/** A workspace whose meta worktree w1 holds a leftover engine worktree on claude/old with one commit. */
function workspace() {
  const top = mkdtempSync(join(tmpdir(), "slice-setup-"));
  const ws = join(top, "ws");
  mkdirSync(ws);
  git(ws, "init", "-q");
  writeFileSync(join(ws, ".gitignore"), "netrunner-engine/\n.claude/worktrees/\n");
  git(ws, "add", ".");
  git(ws, "commit", "-qm", "meta");
  const origin = join(top, "engine.git");
  git(top, "init", "-q", "--bare", origin);
  const seed = join(top, "seed");
  git(top, "clone", "-q", origin, seed);
  writeFileSync(join(seed, "a.txt"), "a\n");
  git(seed, "add", ".");
  git(seed, "commit", "-qm", "a");
  git(seed, "push", "-q", "origin", "HEAD:master");
  git(top, "clone", "-q", origin, join(ws, "netrunner-engine"));
  const w1 = join(ws, ".claude/worktrees/w1");
  git(ws, "worktree", "add", "-q", w1, "-b", "claude/w1");
  const old = join(w1, "netrunner-engine");
  git(join(ws, "netrunner-engine"), "worktree", "add", "-q", old, "-b", "claude/old", "origin/master");
  writeFileSync(join(old, "b.txt"), "b\n");
  git(old, "add", ".");
  git(old, "commit", "-qm", "the earlier slice's fix");
  return { top, ws, w1, old, seed, engine: join(ws, "netrunner-engine"), tip: git(old, "rev-parse", "HEAD") };
}

function setup(cwd, args, gh) {
  const r = spawnSync("bash", [script, ...args], { cwd, encoding: "utf8", env: gh.env });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const noMergedPr = () => fakeGh([{ match: "pr list", out: "" }]);

test("stops on a leftover inner worktree holding unmerged work, and changes nothing", () => {
  const w = workspace();
  const gh = noMergedPr();
  try {
    const r = setup(w.w1, ["new", "engine"], gh);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /STOP\. This folder holds another slice's unmerged work; nothing was changed/);
    assert.match(r.out, /netrunner-engine: leftover worktree on claude\/old holds 1 commit\(s\) not on master and no merged PR/);
    assert.ok(existsSync(join(w.old, "b.txt")), "the leftover worktree was touched");
    assert.equal(spawnSync("git", ["-C", w.engine, "rev-parse", "-q", "--verify", "refs/heads/claude/new"]).status, 1, "a branch was made");
  } finally {
    rmSync(w.top, { recursive: true, force: true });
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("stops on a leftover inner worktree with uncommitted changes, even when its branch is merged", () => {
  const w = workspace();
  const gh = fakeGh([{ match: "pr list .*--head claude/old", out: `${w.tip}\n` }]);
  try {
    writeFileSync(join(w.old, "c.txt"), "not committed\n");
    const r = setup(w.w1, ["new", "engine"], gh);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /claude\/old has 1 uncommitted change/);
  } finally {
    rmSync(w.top, { recursive: true, force: true });
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("removes a leftover whose PR was squash-merged, with its branch, and adds the new worktree", () => {
  const w = workspace();
  const gh = fakeGh([{ match: "pr list -R nhoople/netrunner-engine --head claude/old --state merged", out: `${w.tip}\n` }]);
  try {
    const r = setup(w.w1, ["new", "engine"], gh);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /removed netrunner-engine worktree and its merged branch claude\/old/);
    assert.match(r.out, /added netrunner-engine on claude\/new from origin\/master/);
    assert.equal(git(w.old, "rev-parse", "--abbrev-ref", "HEAD"), "claude/new");
    assert.ok(!existsSync(join(w.old, "b.txt")), "the new worktree is not from origin/master");
  } finally {
    rmSync(w.top, { recursive: true, force: true });
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("removes a leftover whose tip is on master", () => {
  const w = workspace();
  const gh = noMergedPr();
  try {
    git(w.old, "push", "-q", "origin", "HEAD:master");
    const r = setup(w.w1, ["--check"], gh);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /leftover netrunner-engine worktree on claude\/old: merged, so it can go/);
    assert.ok(existsSync(w.old), "--check removed it");
    assert.equal(setup(w.w1, ["new", "engine"], gh).code, 0);
    assert.equal(git(w.old, "rev-parse", "--abbrev-ref", "HEAD"), "claude/new");
  } finally {
    rmSync(w.top, { recursive: true, force: true });
    rmSync(gh.dir, { recursive: true, force: true });
  }
});

test("refuses to run in the main checkout", () => {
  const w = workspace();
  const gh = noMergedPr();
  try {
    const r = setup(w.ws, ["new", "engine"], gh);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /this is the main checkout/);
  } finally {
    rmSync(w.top, { recursive: true, force: true });
    rmSync(gh.dir, { recursive: true, force: true });
  }
});
