// Shared by the Bash hooks that act on a `git commit` or `git push`
// (commit-nudge, public-check, push-gate): find each one in a command, with
// the folder it runs in, and name the GitHub repository a folder belongs to.
//
// Test: node --test .claude/hooks/

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const unquote = (s) => s.replace(/^["']|["']$/g, "");

// For each character of the command, whether it is text rather than shell:
// inside quotes (other than the script of a `bash -c` or `sh -c`) or in a
// heredoc's body. A commit message or PR body that says "git push" is text.
export function textMask(cmd) {
  const mask = new Array(cmd.length).fill(false);
  const bodies = []; // [start, stop) of each heredoc body still ahead
  let i = 0;
  while (i < cmd.length) {
    const body = bodies.find(([start]) => start === i);
    if (body) { mask.fill(true, body[0], body[1]); i = body[1]; continue; }
    const c = cmd[i];
    if (c === "\\") { i += 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < cmd.length && cmd[j] !== c) j += c === '"' && cmd[j] === "\\" ? 2 : 1;
      if (!/\b(?:ba|z)?sh\s+-c\s*$/.test(cmd.slice(0, i))) mask.fill(true, i, j + 1);
      i = j + 1;
      continue;
    }
    const h = /^<<-?\s*(['"]?)(\w+)\1/.exec(cmd.slice(i));
    if (h) {
      // The body starts on the next line and ends at the line holding only the word.
      const nl = cmd.indexOf("\n", i);
      if (nl >= 0) {
        const start = nl + 1;
        const end = new RegExp(`^[ \\t]*${h[2]}[ \\t]*$`, "m").exec(cmd.slice(start));
        bodies.push([start, end ? start + end.index + end[0].length : cmd.length]);
      }
      i += h[0].length;
      continue;
    }
    i++;
  }
  return mask;
}

// Each `git commit` and `git push` in the command, with the folder it runs
// in: `git -C <dir>`, else the last `cd <dir>` before it, else the cwd. One
// inside quoted text or a heredoc body is not a command (`textMask`).
//
// - commit: `all` when it would also take unstaged and untracked files (`-a`,
//   or a `git add` earlier in the command: the hook runs before the command,
//   so nothing is staged yet).
// - push: `args`, its words after `push`. A push that only deletes
//   (`--delete`, `-d`, `:<ref>`) is left out.
export function gitTargets(cmd, cwd) {
  const out = [];
  const re = /\bgit\s+(?:-C\s+("[^"]+"|'[^']+'|\S+)\s+)?(commit|push)\b([^;&|]*)/g;
  const text = textMask(cmd);
  for (const m of cmd.matchAll(re)) {
    if (text[m.index]) continue;
    const before = cmd.slice(0, m.index);
    let dir = cwd;
    const cds = [...before.matchAll(/(?:^|[;&|(]\s*|\bc\s+['"])cd\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/g)];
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
