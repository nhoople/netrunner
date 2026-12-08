#!/usr/bin/env node
/**
 * "Broken on purpose" in a meta pull request body. A new or changed check
 * must show it can fail: the PR breaks what the check guards on purpose,
 * shows the check failing, and says so in a `Broken on purpose:` line under
 * `## Proof` (Sustain in docs/how-we-work.md, decided 2026-12-02). The
 * `PR body` workflow runs this on every meta PR, from the base branch, so a
 * PR cannot loosen the rule that checks it.
 *
 *   BODY="$(cat body.md)" node .github/scripts/check-broken-on-purpose.mjs changed-files.txt
 *
 * `changed-files.txt` lists the PR's files, one per line. When one of them
 * is a check tool (CHECK_TOOLS), the body needs the line, with what was
 * broken and how the check failed, or `n/a — <reason>` (a comment, a rename
 * that changes nothing a check reads). Exits 1 without it.
 *
 * The engine's scripts/check-broken-on-purpose.mjs (engine #1116) is the
 * model. proofSection and brokenOnPurposeProblem are the same code; only
 * CHECK_TOOLS is meta's. The workflow reads this one file alone from the
 * base branch, so it imports nothing. check-broken-on-purpose.test.mjs runs
 * the engine's copy on the same bodies when an engine checkout has it, so
 * the two cannot drift apart unnoticed.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The check tools: the workflows and the scripts they run, the session
 * hooks, the coordinator's slice scripts (.claude/scripts), and the skills'
 * code (not their SKILL.md text). A string ending in
 * `/` covers its folder, another string is one file, and a RegExp matches
 * the path.
 */
export const CHECK_TOOLS = [
  ".github/workflows/",
  ".github/scripts/",
  ".claude/hooks/",
  ".claude/scripts/",
  /^\.claude\/skills\/.+\.(?:mjs|js|sh|py)$/,
];

/** The files in `files` that are check tools. */
export function checkTools(files) {
  return files.filter((file) =>
    CHECK_TOOLS.some((tool) =>
      tool instanceof RegExp
        ? tool.test(file)
        : tool.endsWith("/")
          ? file.startsWith(tool)
          : file === tool,
    ),
  );
}

/** The text of the `## Proof` section, without HTML comments. */
function proofSection(body) {
  const lines = body
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n");
  const start = lines.findIndex((l) => l.trim() === "## Proof");
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

/**
 * What is wrong with `body`'s Broken on purpose line, or null when it has
 * one: `Broken on purpose: <what>` under `## Proof`, in bold or a list item
 * or not, with text after the colon, and a reason after an `n/a`.
 */
export function brokenOnPurposeProblem(body) {
  const line =
    /^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?Broken on purpose(?:\*\*)?[ \t]*:(?:\*\*)?[ \t]*(.*)$/im.exec(
      proofSection(body),
    );
  if (!line) return 'no "Broken on purpose:" line under "## Proof"';
  const text = line[1].trim();
  if (!text) return 'the "Broken on purpose:" line is empty';
  if (/^n\/a\b/i.test(text) && !/^n\/a\s*[—–:-]\s*\S/i.test(text))
    return '"Broken on purpose: n/a" needs a reason: n/a — <reason>';
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = process.argv[2];
  if (!list)
    throw new Error("usage: check-broken-on-purpose.mjs <changed-files.txt>");
  const files = readFileSync(list, "utf8").split("\n").filter(Boolean);
  if (files.length === 0) throw new Error(`${list} lists no changed files`);
  const tools = checkTools(files);
  if (tools.length === 0) {
    console.log("No check tool changed; no Broken on purpose line needed.");
    process.exit(0);
  }
  const problem = brokenOnPurposeProblem(process.env.BODY ?? "");
  if (problem) {
    console.error(`This PR changes check tools:\n  ${tools.join("\n  ")}\n`);
    console.error(`${problem}.`);
    console.error(
      "\nBreak what the check guards on purpose, show the check failing, and " +
        "say so under ## Proof: `Broken on purpose: <what you broke, and how the check failed>`. " +
        "When nothing a check does changed (a comment, a rename), " +
        "write `Broken on purpose: n/a — <reason>`. Editing the PR description reruns this. See Sustain in " +
        "https://github.com/nhoople/netrunner/blob/main/docs/how-we-work.md",
    );
    process.exit(1);
  }
  console.log(
    `Check tools changed (${tools.length}); the Broken on purpose line is there.`,
  );
}
