// Shared by the Bash hooks that act on a `git commit` or `git push`
// (commit-nudge, public-check, push-gate): find each one in a command, with
// the folder it runs in, and name the GitHub repository a folder belongs to.
//
// Test: node --test .claude/hooks/

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const unquote = (s) => s.replace(/^["']|["']$/g, "");

// Each `git commit` and `git push` in the command, with the folder it runs
// in: `git -C <dir>`, else the last `cd <dir>` before it, else the cwd.
//
// - commit: `all` when it would also take unstaged and untracked files (`-a`,
//   or a `git add` earlier in the command: the hook runs before the command,
//   so nothing is staged yet).
// - push: `args`, its words after `push`. A push that only deletes
//   (`--delete`, `-d`, `:<ref>`) is left out.
export function gitTargets(cmd, cwd) {
  const out = [];
  const re = /\bgit\s+(?:-C\s+("[^"]+"|'[^']+'|\S+)\s+)?(commit|push)\b([^;&|]*)/g;
  for (const m of cmd.matchAll(re)) {
    const before = cmd.slice(0, m.index);
    let dir = cwd;
    const cds = [...before.matchAll(/(?:^|[;&|(]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/g)];
    if (cds.length) dir = resolve(dir, unquote(cds.at(-1)[1]));
    if (m[1]) dir = resolve(dir, unquote(m[1]));
    const [, , kind, args] = m;
    if (kind === "push") {
      if (/(?:^|\s)(?:--delete|-d)\b|(?:^|\s):\S/.test(args)) continue;
      out.push({ kind, dir, args: args.split(/\s+/).filter(Boolean).map(unquote) });
    } else {
      const all = /(?:^|\s)(?:--all\b|-[a-zA-Z]*a)/.test(args) || /\bgit\s+(?:-C\s+\S+\s+)?add\b/.test(before);
      out.push({ kind, dir, all });
    }
  }
  return out;
}

// The name of the nhoople repository `dir` belongs to, from its origin URL
// (`netrunner` for the meta repo), or null.
export function originRepo(dir) {
  try {
    const url = execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 3000,
    }).trim();
    return url.match(/[/:]nhoople\/([\w.-]+?)(?:\.git)?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}
