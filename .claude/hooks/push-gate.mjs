#!/usr/bin/env node
// PreToolUse hook (Bash): refuse a `git push` from a netrunner-engine checkout
// unless the engine's push gate passed at the commit being pushed. The gate
// (netrunner-engine/scripts/push-gate.mjs) runs the full suite, regenerates
// the generated tables and runs the repo checks on this machine, so a slice
// does not spend an hour-long CI round on a failure a local run finds
// (TL-ci-rounds). The engine script decides: this hook asks it
// `node scripts/push-gate.mjs --check <rev>` for each commit the push sends
// and passes its reason on.
//
// Checked: HEAD for a push with no refspec (or with --follow-tags), else the
// source of each refspec. Not checked: tags (`--tags`, a refspec naming a
// tag), deletes, other repos, a branch with no push-gate script (from before
// it), and any error inside the hook or the script.
//
// Test: node --test .claude/hooks/

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gitTargets, originRepo } from "./git-targets.mjs";

const SCRIPT = "scripts/push-gate.mjs";
// Options of `git push` that take the next word as their value.
const WITH_VALUE = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

const git = (dir, ...args) =>
  spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", timeout: 5000 });

// The revisions a push sends, from its words after `push`.
export function pushedRevs(args, dir) {
  const words = [];
  let tagsOnly = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (WITH_VALUE.has(a)) i++;
    else if (a === "--tags") tagsOnly = true;
    else if (!a.startsWith("-")) words.push(a);
  }
  const refspecs = words.slice(1);
  if (refspecs.length === 0) return tagsOnly ? [] : ["HEAD"];
  const revs = [];
  for (const spec of refspecs) {
    const src = spec.replace(/^\+/, "").split(":")[0];
    if (!src || src.startsWith("refs/tags/")) continue;
    if (git(dir, "show-ref", "--verify", "--quiet", `refs/tags/${src}`).status === 0) continue;
    revs.push(src);
  }
  return revs;
}

// Why the push from `dir` with these words is refused, or null.
export function refusal(dir, args) {
  if (originRepo(dir) !== "netrunner-engine") return null;
  const top = git(dir, "rev-parse", "--show-toplevel").stdout?.trim();
  if (!top || !existsSync(join(top, SCRIPT))) return null;
  for (const rev of pushedRevs(args, top)) {
    const r = spawnSync(process.execPath, [SCRIPT, "--check", rev], { cwd: top, encoding: "utf8", timeout: 25000 });
    if (r.status === 1) return `${rev}: ${(r.stdout || "").trim()}`;
  }
  return null;
}

function main(raw) {
  let input;
  try { input = JSON.parse(raw); } catch { return; }
  if (input.tool_name !== "Bash") return;
  const cwd = input.cwd && isAbsolute(input.cwd) ? input.cwd : process.cwd();
  for (const t of gitTargets(input.tool_input?.command ?? "", cwd)) {
    if (t.kind !== "push") continue;
    let why = null;
    try { why = refusal(t.dir, t.args); } catch { continue; }
    if (!why) continue;
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Blocked this engine push: the push gate has not passed at what it sends (TL-ci-rounds, CLAUDE.md "Tests before updating a repo"). ${why}`,
      },
    }));
    return;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let raw = "";
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => { try { main(raw); } finally { process.exit(0); } });
}
