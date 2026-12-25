// Tests for slice-check.mjs: the plan cell and PR parsing, the 10.2.2a row
// rule, and running a repo's pr-body workflow on a PR's body today.
// Run: node --test .claude/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeGh } from "./fake-gh.mjs";
import {
  parsePrCell,
  parsePrRef,
  prStateItem,
  runPrBodyWorkflow,
  sliceCell,
  substitute,
  unjudgedLeaks,
  workflowSteps,
} from "./slice-check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const meta = join(here, "../..");
const metaWorkflow = readFileSync(join(meta, ".github/workflows/pr-body.yml"), "utf8");

const body = ({ review = "medium: nothing found.", found = "none", proof = "A test names it." } = {}) =>
  [
    "## Summary",
    "",
    "- A change.",
    "",
    "## Proof",
    "",
    proof,
    ...(review === null ? [] : ["", "## Review", "", review]),
    ...(found === null ? [] : ["", "## Found, not fixed", "", found]),
  ].join("\n");

test("reads a plan's PR cell as PRs and the tag each repo released", () => {
  assert.deepEqual(parsePrCell("cards #341 (`v1.148.6`), engine #1193, #1194 (`v1.148.36`), game #397"), {
    prs: [
      { repo: "cards", number: 341 },
      { repo: "engine", number: 1193 },
      { repo: "engine", number: 1194 },
      { repo: "game", number: 397 },
    ],
    tags: { cards: "v1.148.6", engine: "v1.148.36" },
  });
  assert.throws(() => parsePrCell("#12, engine #13"), /before any repo/);
  // CR before a rule number is a citation, not the CR data repo.
  assert.deepEqual(parsePrCell("engine #1 (CR 8.1 fix), #2").prs, [{ repo: "engine", number: 1 }, { repo: "engine", number: 2 }]);
  assert.deepEqual(parsePrRef("netrunner-game#400"), { repo: "game", number: 400 });
  assert.throws(() => parsePrRef("400"), /not a PR/);
});

test("finds a slice's PR cell in the CR audit plan by its id", () => {
  const plan = readFileSync(join(meta, "docs/plans/cr-audit-standardization-program.md"), "utf8");
  assert.match(sliceCell(plan, "Cut B4"), /engine #1199, #1200 \(`v1\.148\.39`\), game #400/);
  assert.throws(() => sliceCell(plan, "No such slice"), /no row/);
});

test("fails a Found, not fixed row that cites CR 10.2.2a with no fix-now mark or no-leak verdict", () => {
  const rows = [
    "| Muse shows the stack's count to the Corp | CR 10.2.2a | area 6 |",
    "- Kabonesa Wu reveals the count (CR 10.2.2a): filed under area 6",
    "| The spectator sees the card's title | CR 10.2.2a | **Fix-now**, proposed session FX-title |",
    "- Street Peddler (CR 10.2.2a): seat-view-checker: no leak, the count is public",
    "| This is not fix-now: the Runner sees a count | CR 10.2.2a | area 4 |",
    "| This is not a fix-now, filed (CR 10.2.2a) | area 4 |",
    "| A rule with no leak claim | CR 1.2.1 | area 9 |",
  ].join("\n");
  const leaks = unjudgedLeaks(body({ found: rows }));
  assert.deepEqual(leaks.map((l) => l.split(/[(|]/).filter((p) => p.trim())[0].trim()), [
    "Muse shows the stack's count to the Corp",
    "- Kabonesa Wu reveals the count",
    "This is not fix-now: the Runner sees a count",
    "This is not a fix-now, filed",
  ]);
  assert.deepEqual(unjudgedLeaks(body({ found: "none" })), []);
  // A list item's indented second line belongs to the item.
  assert.deepEqual(unjudgedLeaks(body({ found: "- A leak (CR 10.2.2a)\n  seat-view-checker: nothing leaks" })), []);
});

test("accepts a leak filed under its area with the seat leak mark, and not a row that denies being one", () => {
  const rows = [
    "| Muse shows the stack's count to the Corp; seat leak | CR 10.2.2a | area 13 |",
    "- **Seat leak**, filed under area 11: Boomerang names the reinstalled ice (CR 10.2.2a)",
    "| This is not a seat leak: the Runner sees a count | CR 10.2.2a | area 4 |",
    "| The Corp's seat sees a count that may leak | CR 10.2.2a | area 4 |",
  ];
  assert.deepEqual(unjudgedLeaks(body({ found: rows.join("\n") })), rows.slice(2));
});

test("reads a table's header as no finding, even when it names CR 10.2.2a", () => {
  // The header that failed engine #1240.
  const table = [
    "| Finding | CR | Leak (10.2.2a)? | Owner |",
    "|---|---|---|---|",
    "| Let Them Dream's R&D count reads one high | 8.7.2 | seat-view-checker: no leak | area 13 |",
    "| Muse shows the stack's count to the Corp | 10.2.2a | yes | area 6 |",
  ].join("\n");
  const leaks = unjudgedLeaks(body({ found: table }));
  assert.deepEqual(leaks, ["| Muse shows the stack's count to the Corp | 10.2.2a | yes | area 6 |"]);
});

test("reads a sentence that says no finding cites CR 10.2.2a as no row, and still fails a real one", () => {
  // The sentences that failed engine #1205, #1206 and #1207.
  const none = [
    "No finding is a hidden-information leak (CR 10.2.2a).",
    "Each is a skipped test tagged with its area. No hidden-information leak (CR 10.2.2a) was found.",
    "- No hidden-information leak (CR 10.2.2a) was found.",
    "No finding cites CR 10.2.2a.",
    "None of the findings cites 10.2.2a.",
  ];
  for (const sentence of none) assert.deepEqual(unjudgedLeaks(body({ found: sentence })), [], sentence);
  const real = [
    "| No finding row: Muse shows the count | CR 10.2.2a | area 6 |",
    "- Muse shows the stack's count to the Corp (CR 10.2.2a): filed under area 6",
    "No check hides Muse's count from the Corp (CR 10.2.2a): filed under area 6",
    "- No leak-proofing on Kabonesa Wu's reveal (CR 10.2.2a): area 6",
    "No finding is fix-now, but Muse shows the count to the Corp (CR 10.2.2a), filed under area 6.",
    "No leak in the hand; Muse shows the stack's count to the Corp (CR 10.2.2a).",
  ];
  for (const row of real) assert.equal(unjudgedLeaks(body({ found: `${none[0]}\n\n${row}` })).length, 1, row);
});

test("reads the steps of the meta pr-body workflow", () => {
  const steps = workflowSteps(metaWorkflow);
  assert.equal(steps[0].uses, "actions/checkout@v7");
  assert.equal(steps[0].with.path, "base");
  assert.equal(steps[0].with["sparse-checkout"], ".github/scripts/check-broken-on-purpose.mjs");
  assert.ok(steps.some((s) => /Check the Proof, Review/.test(s.name) && s.run.includes('headings=("Proof"')));
  assert.ok(steps.every((s) => s.uses || s.run));
});

test("an unknown ${{ }} expression stops the run rather than passing it through", () => {
  assert.equal(substitute("n=${{ github.event.pull_request.number }}", { "github.event.pull_request.number": "7" }), "n=7");
  assert.throws(() => substitute("${{ secrets.X }}", {}), /cannot fill/);
});

test("a PR passes only when merged with every required check passed", () => {
  const pr = (state, conclusion) => ({ state, statusCheckRollup: [{ name: "test", conclusion }, { name: "pr-body", conclusion: "SUCCESS" }] });
  assert.equal(prStateItem(pr("MERGED", "SUCCESS"), ["test", "pr-body"])[0], true);
  assert.equal(prStateItem(pr("OPEN", "SUCCESS"), ["test", "pr-body"])[0], false);
  const [ok, text] = prStateItem(pr("MERGED", "FAILURE"), ["test", "pr-body"]);
  assert.equal(ok, false);
  assert.match(text, /test failure/);
  assert.match(prStateItem(pr("MERGED", "SUCCESS"), ["jnet"])[1], /jnet missing/);
  // pr-body ran twice: the later run counts, wherever the rollup lists it.
  const rerun = { state: "MERGED", statusCheckRollup: [
    { name: "pr-body", conclusion: "SUCCESS", completedAt: "2026-12-07T10:05:00Z" },
    { name: "pr-body", conclusion: "FAILURE", completedAt: "2026-12-07T10:00:00Z" },
  ] };
  assert.equal(prStateItem(rerun, ["pr-body"])[0], true);
});

// runPrBodyWorkflow on the meta workflow in this checkout, with a fake gh
// that serves the PR's body and files as GitHub would today.
// gh writes a hint to stderr as it does today, which the result leaves out.
const HINT = "hint: if you need to wait for this pull request ...\n  - See `gh event listen --help` for other event types.\n";
function runMeta(todayBody, files) {
  const gh = fakeGh([
    { match: "pulls/5/files", out: files.join("\n") + "\n", err: HINT },
    { match: "pulls/5 --jq", out: todayBody + "\n", err: HINT },
  ]);
  const saved = process.env.PATH;
  process.env.PATH = gh.env.PATH;
  try {
    const ghFileFn = (_repo, path) => (path === ".github/workflows/pr-body.yml" ? metaWorkflow : readFileSync(join(meta, path), "utf8"));
    return runPrBodyWorkflow({ repo: "meta", number: 5 }, { body: "the event's old body" }, { ghFileFn, token: "x" });
  } finally {
    process.env.PATH = saved;
    rmSync(gh.dir, { recursive: true, force: true });
  }
}

test("passes a PR whose body today fills every heading", () => {
  const [ok, text] = runMeta(body({ proof: "Broken on purpose: removed a heading; the check failed." }), [".claude/scripts/watch.sh"]);
  assert.equal(ok, true, text);
  assert.match(text, /Proof Review Found, not fixed filled/);
  assert.doesNotMatch(text, /gh event listen/);
});

test("fails a PR whose body has the Review section removed", () => {
  const [ok, text] = runMeta(body({ review: null }), ["README.md", ".claude/skills/coordinate/SKILL.md"]);
  assert.equal(ok, false);
  assert.match(text, /"## Review" is missing/);
});

test("fails a PR that changes a check tool with no Broken on purpose line", () => {
  const [ok, text] = runMeta(body(), [".claude/scripts/slice-check.mjs"]);
  assert.equal(ok, false);
  assert.match(text, /no "Broken on purpose:" line/);
});
