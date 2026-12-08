// Tests for check-broken-on-purpose.mjs, which the `PR body` workflow runs on
// every meta PR: a PR that changes a check tool says under Proof what it
// broke on purpose and how the check failed.
// Run: node --test .github/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mainRoot } from "../../.claude/hooks/sync-check.mjs";
import { brokenOnPurposeProblem, CHECK_TOOLS, checkTools } from "./check-broken-on-purpose.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const meta = join(here, "../..");
const script = join(here, "check-broken-on-purpose.mjs");

const body = (proof) =>
  [
    "## Summary",
    "",
    "- A change.",
    "",
    "## Proof",
    "",
    "<!-- How the maintainer can see this working. -->",
    proof,
    "",
    "## Review",
    "",
    "medium: nothing found.",
  ].join("\n");

// The bodies the engine's tests/repo/broken-on-purpose.test.ts uses, with the answer each gets.
const CASES = [
  [body("A test names the behavior."), 'no "Broken on purpose:" line under "## Proof"'],
  [
    body("<!-- Broken on purpose: what you broke -->") + "\n\n## Found, not fixed\n\nBroken on purpose: misplaced",
    'no "Broken on purpose:" line under "## Proof"',
  ],
  [body("Broken on purpose:"), 'the "Broken on purpose:" line is empty'],
  [body("Broken on purpose:   "), 'the "Broken on purpose:" line is empty'],
  [body("Broken on purpose: n/a"), '"Broken on purpose: n/a" needs a reason: n/a — <reason>'],
  [body("Broken on purpose: a stale row in the table failed CI"), null],
  [body("**Broken on purpose:** a stale row in the table failed CI"), null],
  [body("- **Broken on purpose**: a stale row in the table failed CI"), null],
  [body("Broken on purpose: n/a — the baseline only shrinks"), null],
  [body("Broken on purpose: N/A - table regenerated, no check changed"), null],
];

/** Runs the script as the workflow does: BODY in the environment, the file list as its argument. */
function run(files, text, rule = script) {
  const dir = mkdtempSync(join(tmpdir(), "broken-on-purpose-"));
  try {
    const list = join(dir, "changed-files.txt");
    writeFileSync(list, `${files.join("\n")}\n`);
    const r = spawnSync(process.execPath, [rule, list], { encoding: "utf8", env: { ...process.env, BODY: text } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("names the check tools among a PR's files: workflows, CI scripts, hooks, and skill code", () => {
  assert.deepEqual(
    checkTools([
      "README.md",
      "docs/how-we-work.md",
      ".github/PULL_REQUEST_TEMPLATE.md",
      ".github/workflows/plan-check.yml",
      ".github/scripts/skill-paths.mjs",
      ".claude/hooks/wait-nudge.mjs",
      ".claude/skills/coordinate/SKILL.md",
      ".claude/skills/plan-status/page.html",
      ".claude/skills/plan-status/plan-status.mjs",
      ".claude/skills/sync/status.sh",
      ".claude/skills/sync/upstream_report.py",
      ".claude/skills/demo/tool.js",
      ".claude/settings.json",
    ]),
    [
      ".github/workflows/plan-check.yml",
      ".github/scripts/skill-paths.mjs",
      ".claude/hooks/wait-nudge.mjs",
      ".claude/skills/plan-status/plan-status.mjs",
      ".claude/skills/sync/status.sh",
      ".claude/skills/sync/upstream_report.py",
      ".claude/skills/demo/tool.js",
    ],
  );
});

test("every folder it names exists, so a renamed folder is not left unguarded", () => {
  const folders = CHECK_TOOLS.filter((t) => typeof t === "string");
  assert.deepEqual(folders.filter((p) => !existsSync(join(meta, p))), []);
});

test("the PR body workflow runs the rule from the base branch, so a PR cannot loosen the rule that checks it", () => {
  const workflow = readFileSync(join(meta, ".github/workflows/pr-body.yml"), "utf8");
  assert.match(workflow, /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}\s+path: base\b/);
  const step = workflow.slice(workflow.indexOf("Check the Broken on purpose line"));
  assert.match(step, /node base\/\.github\/scripts\/check-broken-on-purpose\.mjs "\$RUNNER_TEMP\/changed-files\.txt"/);
  assert.doesNotMatch(step, /node "?\.github\/scripts\/check-broken-on-purpose\.mjs/);
  // The base copy is read alone, so the rule must import nothing from the repo.
  assert.doesNotMatch(readFileSync(script, "utf8"), /^import .* from "\.{1,2}\//m);
});

test("the PR body workflow reads today's body from the API, so a re-run after a body fix checks the fixed body", () => {
  // The event holds the body as it was when the run started; a re-run of an
  // old failed run checked that old text (TL-slice-check).
  const workflow = readFileSync(join(meta, ".github/workflows/pr-body.yml"), "utf8");
  assert.match(workflow, /gh api "repos\/\$GITHUB_REPOSITORY\/pulls\/\$PR" --jq '\.body \/\/ ""' > "\$RUNNER_TEMP\/body-raw\.md"/);
  assert.match(workflow, /< "\$RUNNER_TEMP\/body-raw\.md"/);
  assert.match(workflow, /BODY="\$\(cat "\$RUNNER_TEMP\/body-raw\.md"\)" node base\//);
  assert.doesNotMatch(workflow, /github\.event\.pull_request\.body/);
});

test("the PR body workflow runs from the base branch's copy of itself and checks out no PR code, so a PR cannot skip it by editing it", () => {
  const workflow = readFileSync(join(meta, ".github/workflows/pr-body.yml"), "utf8");
  // pull_request_target runs the base branch's copy of this file.
  assert.match(workflow, /^ {2}pull_request_target:$/m);
  // and not pull_request, which runs the PR's own copy.
  assert.doesNotMatch(workflow, /^ {2}pull_request:$/m);
  // Every checkout is of the base branch: none of the PR's head.
  const checkouts = workflow.split("uses: actions/checkout@").slice(1);
  assert.ok(checkouts.length > 0);
  for (const step of checkouts) assert.match(step.split(/\n\s+- /)[0], /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.doesNotMatch(workflow, /pull_request\.head\.(sha|ref)/);
});

/** The heading check's `run:` script, read from the workflow, run in bash on `files` and `text`. */
function headingCheck(files, text) {
  const workflow = readFileSync(join(meta, ".github/workflows/pr-body.yml"), "utf8");
  const from = workflow.indexOf("- name: Check the Proof, Review, and Found, not fixed headings");
  assert.ok(from >= 0, "no heading check step in pr-body.yml");
  const lines = workflow.slice(workflow.indexOf("run: |", from)).split("\n").slice(1);
  const end = lines.findIndex((l) => l.trim() && !l.startsWith(" ".repeat(10)));
  const bash = lines.slice(0, end < 0 ? undefined : end).map((l) => l.slice(10)).join("\n");
  const dir = mkdtempSync(join(tmpdir(), "pr-body-headings-"));
  try {
    writeFileSync(join(dir, "changed-files.txt"), `${files.join("\n")}\n`);
    // The step before it saves the PR's body, read from the API, here.
    writeFileSync(join(dir, "body-raw.md"), `${text}\n`);
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", bash], { encoding: "utf8", env: { ...process.env, RUNNER_TEMP: dir } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const filled = "## Proof\n\nA test.\n\n## Review\n\nnone — docs.\n\n## Found, not fixed\n\nnone\n";

test("a PR body fills Proof, Review and Found, not fixed, as in the engine and the game", () => {
  const code = [".claude/hooks/wait-nudge.mjs", "README.md"];
  assert.equal(headingCheck(code, filled).code, 0);
  const noReview = headingCheck(code, "## Proof\n\nA test.\n\n## Found, not fixed\n\nnone\n");
  assert.equal(noReview.code, 1, noReview.out);
  assert.match(noReview.out, /"## Review" is missing/);
  const empty = headingCheck(code, "## Proof\n\nA test.\n\n## Review\n\n<!-- the template's comment -->\n\n## Found, not fixed\n\nnone\n");
  assert.equal(empty.code, 1, empty.out);
  assert.match(empty.out, /"## Review" is empty/);
});

test("a plan-only or docs-only PR needs only Proof", () => {
  const docs = ["docs/plans/product-ui.md", "docs/how-we-work.md", "README.md"];
  assert.equal(headingCheck(docs, "## Proof\n\nThe plan check passes.\n").code, 0);
  const noProof = headingCheck(docs, "## Summary\n\nA plan update.\n");
  assert.equal(noProof.code, 1, noProof.out);
  assert.match(noProof.out, /"## Proof" is missing/);
  // One file that is not Markdown makes it a code PR again.
  const mixed = headingCheck([...docs, ".claude/skills/plan-status/plan-status.mjs"], "## Proof\n\nThe plan check passes.\n");
  assert.equal(mixed.code, 1, mixed.out);
  assert.match(mixed.out, /"## Review" is missing/);
  // A skill's or an agent's .md is not a doc here: it changes how sessions work.
  const skill = headingCheck(["docs/how-we-work.md", ".claude/skills/sync/SKILL.md"], "## Proof\n\nA rule.\n");
  assert.equal(skill.code, 1, skill.out);
  assert.match(skill.out, /"## Review" is missing/);
  const none = headingCheck([], filled);
  assert.equal(none.code, 1, none.out);
  assert.match(none.out, /file list is empty/);
});

test("fails a body with no line under Proof, an empty line, and an n/a without a reason; passes the rest", () => {
  for (const [text, want] of CASES) assert.equal(brokenOnPurposeProblem(text), want, text);
});

test("the script fails a PR that changes a check tool without the line, and passes one that changes none", () => {
  const tools = [".github/workflows/pr-body.yml", "docs/how-we-work.md"];
  const missing = run(tools, body("A test names the behavior."));
  assert.equal(missing.code, 1, missing.out);
  assert.match(missing.out, /changes check tools:\n {2}\.github\/workflows\/pr-body\.yml\n/);
  assert.match(missing.out, /no "Broken on purpose:" line under "## Proof"\./);

  const empty = run(tools, body("Broken on purpose:"));
  assert.equal(empty.code, 1, empty.out);
  assert.match(empty.out, /the "Broken on purpose:" line is empty\./);

  const filled = run(tools, body("Broken on purpose: an empty line failed the PR body check"));
  assert.equal(filled.code, 0, filled.out);

  const docs = run(["docs/how-we-work.md", ".claude/skills/coordinate/SKILL.md"], body("n/a — docs only"));
  assert.equal(docs.code, 0, docs.out);
  assert.match(docs.out, /No check tool changed/);
});

test("gives the same answer as the engine's rule on every body, when an engine checkout has it", async (t) => {
  // The engine's copy at its master when the local checkout has fetched it,
  // else at the checkout's HEAD (the README pin in the Skill check).
  const engine = process.env.LOOKUP_ENGINE || join(mainRoot(meta), "netrunner-engine");
  let source = null;
  let ref = null;
  for (const r of ["origin/master", "HEAD"]) {
    const s = spawnSync("git", ["-C", engine, "show", `${r}:scripts/check-broken-on-purpose.mjs`], { encoding: "utf8" });
    if (s.status === 0) { source = s.stdout; ref = r; break; }
  }
  if (!source) {
    t.skip(`no scripts/check-broken-on-purpose.mjs in ${engine} (the engine pin predates engine #1116)`);
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "engine-broken-on-purpose-"));
  try {
    const file = join(dir, "check-broken-on-purpose.mjs");
    writeFileSync(file, source);
    const engineRule = await import(pathToFileURL(file).href);
    for (const [text] of CASES)
      assert.equal(brokenOnPurposeProblem(text), engineRule.brokenOnPurposeProblem(text), `engine ${ref}: ${text}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
