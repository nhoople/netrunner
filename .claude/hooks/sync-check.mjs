#!/usr/bin/env node
// SessionStart hook: check that the five checkouts are in the state /sync
// leaves them in (docs/git-hygiene.md), and tell the session what is not.
// Silent when everything matches GitHub. Never blocks.
//
// CLAUDE.md: "If a later session finds a repo off that state, finish the sync
// before new work." Slice sessions keep branches in worktrees on purpose, so
// the report separates this checkout's problems from branches a running
// session may own.
//
// An archived session's meta worktree folder stays under .claude/worktrees/:
// the app keeps it ready and reuses it for a new session, or removes it
// itself. Such a folder is detached, clean, on main, and holds no inner repo
// worktree. It is not a sync problem and no one should delete it, so the
// report calls it a reuse folder and stays silent when that is all it finds.
//
// A worktree whose folder is gone (a session's scratch folder was cleared)
// still shows in `git worktree list` until it is pruned. git status cannot
// run there, so the check once called two such records "uncommitted changes"
// and "in use" (2026-12-15). It reports them as stale records instead, with
// the prune command.
//
// It also reports a local copy of netrunnerdb.com's rulings (/sync step 4,
// nrdb_rulings.py, in ../upstream/netrunnerdb-rulings beside the workspace)
// fetched more than 7 days ago, since lookup --rulings reads it as the current
// rulings. It reads the copy's date only and never fetches; with no copy it
// says nothing (lookup --rulings says so itself). LOOKUP_RULINGS_COPY names
// another copy folder, as for lookup.
//
// Test: node --test .claude/hooks/

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPOS = [
  { dir: ".", name: "netrunner", base: "main" },
  { dir: "netrunner-engine", name: "netrunner-engine", base: "master" },
  { dir: "netrunner-cards-data", name: "netrunner-cards-data", base: "master" },
  { dir: "netrunner-comprehensive-rules-data", name: "netrunner-comprehensive-rules-data", base: "master" },
  { dir: "netrunner-game", name: "netrunner-game", base: "master" },
];

const FETCH_TIMEOUT_MS = 8000;

function git(cwd, args) {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout || "").trimEnd() };
}

function fetch(cwd) {
  return new Promise((done) => {
    const p = spawn("git", ["-C", cwd, "fetch", "-q", "--prune", "origin"], { stdio: "ignore" });
    const t = setTimeout(() => { p.kill(); done(false); }, FETCH_TIMEOUT_MS);
    p.on("close", (code) => { clearTimeout(t); done(code === 0); });
    p.on("error", () => { clearTimeout(t); done(false); });
  });
}

// The main checkout's folder, also from inside a worktree of the meta repo.
export function mainRoot(from) {
  const r = git(from, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  return r.ok ? dirname(r.out) : from;
}

export function parseWorktrees(porcelain) {
  const out = [];
  let cur = null;
  for (const line of porcelain.split("\n")) {
    if (line.startsWith("worktree ")) { cur = { path: line.slice(9), branch: null, head: null }; out.push(cur); }
    else if (cur && line.startsWith("HEAD ")) cur.head = line.slice(5);
    else if (cur && line.startsWith("branch refs/heads/")) cur.branch = line.slice(18);
  }
  return out;
}

// Read one checkout's state. Pure git reads; the fetch happens before.
export function readRepo(root, repo, fetched) {
  const path = resolve(root, repo.dir);
  if (!git(path, ["rev-parse", "--git-dir"]).ok) return { ...repo, path, missing: true };
  const branch = git(path, ["rev-parse", "--abbrev-ref", "HEAD"]).out;
  const dirty = git(path, ["status", "--porcelain"]).out.split("\n").filter(Boolean);
  const [ahead, behind] = git(path, ["rev-list", "--left-right", "--count", `${repo.base}...origin/${repo.base}`])
    .out.split(/\s+/).map(Number);
  const worktrees = parseWorktrees(git(path, ["worktree", "list", "--porcelain"]).out)
    .filter((w) => resolve(w.path) !== path)
    .map((w) => {
      if (!existsSync(w.path)) {
        // The folder is gone: only git's record of it is left.
        const onBase = !!w.head && git(path, ["merge-base", "--is-ancestor", w.head, `origin/${repo.base}`]).ok;
        return { ...w, missing: true, onBase };
      }
      if (w.branch) return w;
      // A detached worktree: is it clean, and is its commit already on the base?
      const status = git(w.path, ["status", "--porcelain"]);
      const clean = status.ok && status.out === "";
      const onBase = !!w.head && git(path, ["merge-base", "--is-ancestor", w.head, `origin/${repo.base}`]).ok;
      return { ...w, clean, onBase };
    });
  const branches = git(path, ["for-each-ref", "--format=%(refname:short)\t%(upstream:track)", "refs/heads/"]).out
    .split("\n").filter(Boolean)
    .map((l) => l.split("\t"))
    .filter(([b]) => b !== repo.base && b !== branch)
    .map(([b, track]) => ({
      name: b,
      gone: /gone/.test(track || ""),
      merged: git(path, ["merge-base", "--is-ancestor", b, `origin/${repo.base}`]).ok,
      worktree: worktrees.find((w) => w.branch === b && !w.missing)?.path ?? null,
    }));
  return { ...repo, path, fetched, branch, dirty, ahead: ahead || 0, behind: behind || 0, worktrees, branches };
}

export const COPY_DAYS = 7;

// The date of the local rulings copy: null when there is none, days null when
// its date cannot be read.
export function rulingsCopy(root, env = process.env, now = new Date()) {
  const file = join(env.LOOKUP_RULINGS_COPY || join(root, "..", "upstream", "netrunnerdb-rulings"), "rulings-page.json");
  if (!existsSync(file)) return null;
  let fetched = null;
  try {
    fetched = JSON.parse(readFileSync(file, "utf8")).fetched ?? null;
  } catch {}
  const t = Date.parse(fetched);
  return { fetched, days: Number.isNaN(t) ? null : Math.floor((now - t) / 86400000) };
}

// Turn the state of every checkout into the report, or null when all is in sync.
export function summarize(repos, { root, projectDir, copy = null }) {
  const rel = (p) => relative(root, p) || ".";
  const mine = (p) => projectDir && resolve(p) === resolve(projectDir);
  const fix = [], inUse = [], leftover = [], unmerged = [], notes = [], ready = [], stale = [];
  // Every worktree of an inner repo: a meta folder holding one is in use.
  const inner = repos.filter((r) => !r.missing && r.dir !== ".").flatMap((r) => r.worktrees || []).filter((w) => !w.missing).map((w) => resolve(w.path));
  const holdsInner = (p) => inner.some((q) => q.startsWith(resolve(p) + "/"));

  for (const r of repos) {
    if (r.missing) { fix.push(`${r.name}: checkout missing at ${rel(r.path)}`); continue; }
    if (!r.fetched) notes.push(`${r.name}: fetch failed, so ahead/behind is from the last fetch`);
    if (r.branch !== r.base) fix.push(`${r.name}: main checkout is on ${r.branch === "HEAD" ? "a detached HEAD" : r.branch}, not ${r.base}`);
    if (r.dirty.length) fix.push(`${r.name}: ${r.dirty.length} uncommitted change(s) in the main checkout (${r.dirty.slice(0, 3).map((l) => l.slice(3)).join(", ")}${r.dirty.length > 3 ? ", ..." : ""})`);
    if (r.ahead) fix.push(`${r.name}: local ${r.base} has ${r.ahead} commit(s) not on origin`);
    if (r.behind) fix.push(`${r.name}: local ${r.base} is ${r.behind} commit(s) behind origin (fast-forward it)`);

    for (const b of r.branches) {
      const why = b.gone ? "deleted on GitHub" : b.merged ? `nothing beyond ${r.base}` : null;
      const label = `${r.name} ${b.name}`;
      if (b.worktree) {
        const tags = [`worktree ${rel(b.worktree)}`, mine(b.worktree) && "this session", why].filter(Boolean);
        inUse.push(`${label} (${tags.join(", ")})`);
      } else if (why) leftover.push(`${label} (${why})`);
      else unmerged.push(label);
    }
    for (const w of r.worktrees.filter((w) => w.missing)) {
      const why = [
        "folder gone",
        w.branch && `branch ${w.branch}`,
        !w.branch && w.onBase === false && `commit ${(w.head || "").slice(0, 9)} not on ${r.base}`,
      ].filter(Boolean);
      stale.push(`${r.name} ${rel(w.path)} (${why.join(", ")}; clear with: git -C ${rel(r.path)} worktree prune)`);
    }
    for (const w of r.worktrees.filter((w) => !w.branch && !w.missing)) {
      if (r.dir === "." && w.clean && w.onBase && !mine(w.path) && !holdsInner(w.path)) {
        ready.push(rel(w.path));
        continue;
      }
      const why = [
        mine(w.path) && "this session",
        w.clean === false && "uncommitted changes",
        w.onBase === false && `commit not on ${r.base}`,
        r.dir === "." && holdsInner(w.path) && "holds an inner repo worktree",
      ].filter(Boolean);
      inUse.push(`${r.name} detached worktree ${rel(w.path)}${why.length ? ` (${why.join(", ")})` : ""}`);
    }
  }

  const rulings = [];
  if (copy && copy.days === null) rulings.push("the local copy of netrunnerdb.com's rulings has no date this can read: refresh it with /sync step 4");
  else if (copy && copy.days > COPY_DAYS)
    rulings.push(`the local copy of netrunnerdb.com's rulings was fetched ${String(copy.fetched).slice(0, 10)}, ${copy.days} days ago (more than ${COPY_DAYS}), so lookup --rulings may miss newer rulings: refresh it with /sync step 4 (python3 -I .claude/skills/sync/nrdb_rulings.py --if-due)`);

  if (!fix.length && !inUse.length && !leftover.length && !unmerged.length && !stale.length && !rulings.length) return null;

  const lines = ["Workspace sync check (session start; see CLAUDE.md, End-of-session sync):"];
  const section = (title, items) => { if (items.length) lines.push(title, ...items.map((i) => `- ${i}`)); };
  section("Off the synced state (finish the sync before new work):", fix);
  section("Leftover branches with no worktree (/sync can delete them):", leftover);
  section("Worktree records whose folder is gone (no files are left in them; /sync prunes them):", stale);
  section("Branches with unmerged work and no worktree (find whose they are before deleting):", unmerged);
  section("Branches and worktrees in use, likely by a slice session (leave them; check mcp__ccd_session_mgmt__list_sessions before touching):", inUse);
  section("The app's reuse folders (clean, on main, no slice inside; the app reuses or removes them itself, so /sync leaves them and no one deletes them):", ready);
  section("Rulings copy:", rulings);
  section("Notes:", notes);
  lines.push("Never sync, delete or rebase another session's branch or worktree. Tell Nathaniel what this found in one or two lines before starting his request.");

  const counts = [
    fix.length && `${fix.length} to fix`,
    leftover.length && `${leftover.length} leftover branch(es)`,
    stale.length && `${stale.length} stale worktree record(s)`,
    unmerged.length && `${unmerged.length} unmerged branch(es)`,
    inUse.length && `${inUse.length} in use by sessions`,
    rulings.length && `rulings copy ${copy.days === null ? "undated" : `${copy.days} days old`}`,
  ].filter(Boolean).join(", ");
  return { context: lines.join("\n"), banner: `Sync check: ${counts}.`, needsSync: fix.length + leftover.length + unmerged.length + stale.length + rulings.length > 0 };
}

async function main() {
  let input = {};
  try {
    let raw = "";
    for await (const c of process.stdin) raw += c;
    input = raw ? JSON.parse(raw) : {};
  } catch {}
  const here = dirname(fileURLToPath(import.meta.url));
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || resolve(here, "../..");
  const root = mainRoot(projectDir);
  const fetched = await Promise.all(REPOS.map((r) => fetch(join(root, r.dir))));
  const repos = REPOS.map((r, i) => readRepo(root, r, fetched[i]));
  const report = summarize(repos, { root, projectDir, copy: rulingsCopy(root) });
  if (!report) return;
  const out = { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: report.context } };
  if (report.needsSync) out.systemMessage = report.banner;
  process.stdout.write(JSON.stringify(out));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {}).finally(() => process.exit(0));
}
