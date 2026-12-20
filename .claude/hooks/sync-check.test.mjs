// The session-start sync check: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseWorktrees, readRepo, rulingsCopy, summarize } from "./sync-check.mjs";

const root = "/w";
const clean = (over = {}) => ({
  dir: ".", name: "netrunner", base: "main", path: "/w", fetched: true,
  branch: "main", dirty: [], ahead: 0, behind: 0, worktrees: [], branches: [], ...over,
});

test("silent when every checkout is synced", () => {
  assert.equal(summarize([clean(), clean({ name: "netrunner-engine", base: "master", branch: "master" })], { root }), null);
});

test("flags the main checkout off its branch, dirty, ahead, or behind", () => {
  const r = summarize([clean({ branch: "claude/x", dirty: [" M README.md"], ahead: 2, behind: 1 })], { root });
  assert.match(r.context, /main checkout is on claude\/x, not main/);
  assert.match(r.context, /1 uncommitted change\(s\) in the main checkout \(README\.md\)/);
  assert.match(r.context, /has 2 commit\(s\) not on origin/);
  assert.match(r.context, /1 commit\(s\) behind origin/);
  assert.equal(r.needsSync, true);
  assert.match(r.banner, /4 to fix/);
});

test("sorts branches into leftover, unmerged, and in use", () => {
  const r = summarize([clean({
    worktrees: [{ path: "/w/.claude/worktrees/s1", branch: "claude/s1" }, { path: "/w/.claude/worktrees/old", branch: null }],
    branches: [
      { name: "claude/done", gone: true, merged: false, worktree: null },
      { name: "claude/empty", gone: false, merged: true, worktree: null },
      { name: "claude/wip", gone: false, merged: false, worktree: null },
      { name: "claude/s1", gone: false, merged: false, worktree: "/w/.claude/worktrees/s1" },
    ],
  })], { root, projectDir: "/w/.claude/worktrees/s1" });
  const [, leftover] = r.context.split("Leftover branches");
  assert.match(leftover, /netrunner claude\/done \(deleted on GitHub\)/);
  assert.match(leftover, /netrunner claude\/empty \(nothing beyond main\)/);
  assert.match(r.context, /unmerged work and no worktree[^]*- netrunner claude\/wip/);
  assert.match(r.context, /in use[^]*claude\/s1 \(worktree \.claude\/worktrees\/s1, this session\)/);
  assert.match(r.context, /detached worktree \.claude\/worktrees\/old/);
  assert.match(r.context, /Never sync, delete or rebase another session's branch/);
});

test("only branches in use is reported without a banner", () => {
  const r = summarize([clean({
    branches: [{ name: "claude/s1", gone: false, merged: false, worktree: "/w/.claude/worktrees/s1" }],
  })], { root });
  assert.equal(r.needsSync, false);
  assert.match(r.context, /in use/);
});

test("the app's clean reuse folders on main are not called in use", () => {
  // An archived session's meta folder stays for the app to reuse. The check
  // called it "in use", so a sync removed two of them (2026-12-11).
  const kept = { path: "/w/.claude/worktrees/kept", branch: null, head: "a", clean: true, onBase: true };
  assert.equal(summarize([clean({ worktrees: [kept] })], { root }), null, "only reuse folders: silent");

  const r = summarize([
    clean({
      worktrees: [
        kept,
        { path: "/w/.claude/worktrees/dirty", branch: null, head: "b", clean: false, onBase: true },
        { path: "/w/.claude/worktrees/ahead", branch: null, head: "c", clean: true, onBase: false },
        { path: "/w/.claude/worktrees/slice", branch: null, head: "d", clean: true, onBase: true },
        { path: "/w/.claude/worktrees/mine", branch: null, head: "e", clean: true, onBase: true },
      ],
    }),
    clean({
      dir: "netrunner-engine", name: "netrunner-engine", base: "master", branch: "master", path: "/w/netrunner-engine",
      worktrees: [{ path: "/w/.claude/worktrees/slice/netrunner-engine", branch: "claude/s2" }],
      branches: [{ name: "claude/s2", gone: false, merged: false, worktree: "/w/.claude/worktrees/slice/netrunner-engine" }],
    }),
  ], { root, projectDir: "/w/.claude/worktrees/mine" });
  const [inUse, ready] = r.context.split("The app's reuse folders");
  assert.match(ready, /- \.claude\/worktrees\/kept\n/);
  assert.doesNotMatch(inUse, /worktrees\/kept\b/);
  assert.match(inUse, /detached worktree \.claude\/worktrees\/dirty \(uncommitted changes\)/);
  assert.match(inUse, /detached worktree \.claude\/worktrees\/ahead \(commit not on main\)/);
  assert.match(inUse, /detached worktree \.claude\/worktrees\/slice \(holds an inner repo worktree\)/);
  assert.match(inUse, /detached worktree \.claude\/worktrees\/mine \(this session\)/);
  assert.equal(r.needsSync, false);
});

test("worktree records whose folder is gone are stale, not uncommitted or in use", () => {
  // Two engine records under a cleared scratch folder were reported as
  // "uncommitted changes" and "in use" (2026-12-15).
  const r = summarize([
    clean(),
    clean({
      dir: "netrunner-engine", name: "netrunner-engine", base: "master", branch: "master", path: "/w/netrunner-engine",
      worktrees: [
        { path: "/tmp/s/wt-a", branch: null, head: "aaaaaaaaaaaa", missing: true, onBase: true },
        { path: "/tmp/s/wt-b", branch: null, head: "bbbbbbbbbbbb", missing: true, onBase: false },
        { path: "/tmp/s/wt-c", branch: "claude/c", head: "cccc", missing: true, onBase: false },
      ],
      branches: [{ name: "claude/c", gone: false, merged: false, worktree: null }],
    }),
  ], { root });
  assert.doesNotMatch(r.context, /uncommitted|in use/);
  const [, stale] = r.context.split("Worktree records whose folder is gone");
  assert.match(stale, /netrunner-engine \.\.\/tmp\/s\/wt-a \(folder gone; clear with: git -C netrunner-engine worktree prune\)/);
  assert.match(stale, /wt-b \(folder gone, commit bbbbbbbbb not on master;/);
  assert.match(stale, /wt-c \(folder gone, branch claude\/c;/);
  assert.match(r.context, /Branches with unmerged work and no worktree[^]*netrunner-engine claude\/c/);
  assert.equal(r.needsSync, true);
  assert.match(r.banner, /3 stale worktree record\(s\)/);
});

test("a missing checkout or failed fetch is reported", () => {
  const r = summarize([clean({ fetched: false }), { name: "netrunner-game", path: "/w/netrunner-game", missing: true }], { root });
  assert.match(r.context, /netrunner-game: checkout missing at netrunner-game/);
  assert.match(r.context, /netrunner: fetch failed/);
});

test("parses git worktree list --porcelain", () => {
  const wts = parseWorktrees("worktree /w\nHEAD abc\nbranch refs/heads/main\n\nworktree /w/t\nHEAD def\ndetached\n");
  assert.deepEqual(wts, [{ path: "/w", branch: "main", head: "abc" }, { path: "/w/t", branch: null, head: "def" }]);
});

test("reads a real checkout: off branch, gone, merged, unmerged, and worktree branches", () => {
  const tmp = mkdtempSync(join(tmpdir(), "sync-check-"));
  const g = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env = ["-c", "user.name=t", "-c", "user.email=test@example.com", "-c", "init.defaultBranch=main"];
  const origin = join(tmp, "origin.git");
  const work = join(tmp, "work");
  execFileSync("git", [...env, "init", "-q", "--bare", origin]);
  execFileSync("git", [...env, "clone", "-q", origin, work], { stdio: "ignore" });
  const commit = (msg) => { writeFileSync(join(work, "f"), msg); g(work, "add", "f"); g(work, ...env, "commit", "-qm", msg); };
  commit("one");
  g(work, "push", "-q", "-u", "origin", "main");
  // gone: pushed, then deleted on the remote.
  g(work, "switch", "-qc", "claude/gone"); commit("two");
  g(work, "push", "-q", "-u", "origin", "claude/gone");
  g(work, "push", "-q", "origin", "--delete", "claude/gone");
  g(work, "fetch", "-q", "--prune");
  // unmerged: local commit, never pushed.
  g(work, "switch", "-qc", "claude/wip", "main"); commit("three");
  // in a worktree.
  g(work, "worktree", "add", "-q", "-b", "claude/s1", join(tmp, "wt"), "main");
  // detached worktrees: one on main and clean, one with a change.
  g(work, "worktree", "add", "-q", "--detach", join(tmp, "kept"), "main");
  g(work, "worktree", "add", "-q", "--detach", join(tmp, "dirty"), "main");
  writeFileSync(join(tmp, "dirty", "f"), "changed");
  // a worktree whose folder was deleted: only git's record is left.
  g(work, "worktree", "add", "-q", "--detach", join(tmp, "vanished"), "main");
  rmSync(join(tmp, "vanished"), { recursive: true, force: true });
  // the main checkout is left on a fresh branch with a change.
  g(work, "switch", "-qc", "claude/here", "main");
  writeFileSync(join(work, "f"), "dirty");

  const r = readRepo(tmp, { dir: "work", name: "work", base: "main" }, true);
  assert.equal(r.branch, "claude/here");
  assert.deepEqual(r.dirty, [" M f"], "the status line keeps its leading space, so the file name is whole");
  assert.equal(r.ahead, 0);
  const byName = Object.fromEntries(r.branches.map((b) => [b.name, b]));
  assert.equal(byName["claude/here"], undefined, "the checked-out branch is reported once, as off-branch");
  assert.equal(byName["claude/gone"].gone, true);
  assert.equal(byName["claude/wip"].merged, false);
  assert.equal(byName["claude/wip"].worktree, null);
  assert.match(byName["claude/s1"].worktree, /wt$/);
  const detached = Object.fromEntries(r.worktrees.filter((w) => !w.branch).map((w) => [w.path.split("/").pop(), w]));
  assert.deepEqual([detached.kept.clean, detached.kept.onBase], [true, true]);
  assert.deepEqual([detached.dirty.clean, detached.dirty.onBase], [false, true]);
  assert.deepEqual([detached.vanished.missing, detached.vanished.onBase, detached.vanished.clean], [true, true, undefined]);
  assert.equal(detached.kept.missing, undefined);
});

test("run as the SessionStart hook, it prints its report for the session", () => {
  // The tests above call summarize() directly, so a hook that never printed
  // its report passed them (TL-check-audit). This runs the hook itself on a
  // folder with none of the five checkouts.
  const dir = mkdtempSync(join(tmpdir(), "sync-check-hook-"));
  const hook = join(import.meta.dirname, "sync-check.mjs");
  let r;
  try {
    r = spawnSync(process.execPath, [hook], {
      input: JSON.stringify({ hook_event_name: "SessionStart", cwd: dir }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir, LOOKUP_RULINGS_COPY: join(dir, "no-copy") },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(out.hookSpecificOutput.additionalContext, /netrunner-game: checkout missing at netrunner-game/);
  assert.match(out.systemMessage, /^Sync check: /);
  assert.doesNotMatch(out.hookSpecificOutput.additionalContext, /Rulings copy/, "no copy: nothing to say about it");
});

// The local copy of netrunnerdb.com's rulings that /sync step 4 keeps; only its
// date matters here. Invented, with no rulings.
function copyDated(dir, daysAgo, now = Date.now()) {
  const copy = join(dir, "copy");
  mkdirSync(copy, { recursive: true });
  writeFileSync(join(copy, "rulings-page.json"), JSON.stringify({ fetched: new Date(now - daysAgo * 86400000).toISOString(), titles: {} }));
  return copy;
}

test("a rulings copy more than 7 days old is reported; 7 days or none is not", () => {
  const dir = mkdtempSync(join(tmpdir(), "sync-check-copy-"));
  try {
    const now = new Date("2026-12-20T12:00:00Z");
    const age = (days) => rulingsCopy(dir, { LOOKUP_RULINGS_COPY: copyDated(dir, days, now.getTime()) }, now);
    assert.equal(summarize([clean()], { root, copy: age(7) }), null, "7 days old: silent");
    assert.equal(rulingsCopy(dir, { LOOKUP_RULINGS_COPY: join(dir, "none") }, now), null, "no copy: nothing to read");
    const r = summarize([clean()], { root, copy: age(8) });
    assert.match(r.context, /^Rulings copy:\n- the local copy of netrunnerdb\.com's rulings was fetched 2026-12-12, 8 days ago \(more than 7\).*\/sync step 4/m);
    assert.equal(r.banner, "Sync check: rulings copy 8 days old.");
    assert.equal(r.needsSync, true);
    writeFileSync(join(dir, "copy", "rulings-page.json"), "{");
    assert.match(summarize([clean()], { root, copy: rulingsCopy(dir, { LOOKUP_RULINGS_COPY: join(dir, "copy") }, now) }).context, /has no date this can read/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("run as the SessionStart hook with a copy dated 8 days back, it prints the notice", () => {
  const dir = mkdtempSync(join(tmpdir(), "sync-check-hook-copy-"));
  let r;
  try {
    r = spawnSync(process.execPath, [join(import.meta.dirname, "sync-check.mjs")], {
      input: JSON.stringify({ hook_event_name: "SessionStart", cwd: dir }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir, LOOKUP_RULINGS_COPY: copyDated(dir, 8) },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.match(out.hookSpecificOutput.additionalContext, /^Rulings copy:\n- the local copy of netrunnerdb\.com's rulings was fetched \d{4}-\d\d-\d\d, 8 days ago/m);
  assert.match(out.systemMessage, /rulings copy 8 days old\.$/);
});
