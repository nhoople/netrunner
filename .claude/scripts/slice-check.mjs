#!/usr/bin/env node
/**
 * slice-check: check a finished slice in one command, the way the coordinate
 * skill's "When a slice reports back" list asks, and print PASS or FAIL per
 * item. Everything is read from GitHub, not from local checkouts.
 *
 *   node .claude/scripts/slice-check.mjs engine#1199 engine#1200 game#400 --tag engine=v1.148.39
 *   node .claude/scripts/slice-check.mjs --slice "Cut B4"      # PRs and tags from the plan's row
 *   node .claude/scripts/slice-check.mjs --slice B1 --plan docs/plans/<plan>.md
 *
 * A PR is `<repo>#<n>`, the repo one of meta, engine, game, cards, cr. A
 * slice that released names each tag with `--tag <repo>=<tag>`; with
 * `--slice`, the plan's PR cell names them, as in
 * "engine #1199, #1200 (`v1.148.39`), game #400".
 *
 * For each PR:
 * - it is merged, and the checks its repo's ruleset requires passed;
 * - its body passes the repo's own `pr-body` workflow, run here on the body
 *   as it is today, under the rule on the default branch today (the Proof,
 *   Review and "Found, not fixed" headings, and Broken on purpose where the
 *   repo has that rule). The workflow's steps run as written; only the
 *   checkout steps are fetched files;
 * - each "Found, not fixed" row that cites CR 10.2.2a (a hidden-information
 *   leak) carries a "seat leak" or fix-now mark, or a seat-view-checker
 *   verdict that nothing leaks (LEAK_VERDICT). 6b filed two live leaks as ordinary findings.
 * For each release tag: it is a commit on the default branch, and it contains
 * every PR of its repo the slice names (8c's tag was cut before its last fix).
 * An engine PR that changes src/ with no tag named fails: it needs a release.
 * For the pins, read by `status.sh --pins` from origin: the game pins the
 * engine tag or a later one, and the engine and the game pin the cards tag or
 * a later one.
 *
 * Exits 1 when any item fails. Test: node --test .claude/scripts/
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OWNER = "nhoople";
const here = dirname(fileURLToPath(import.meta.url));
const meta = join(here, "../..");

/** The short names a slice uses, the GitHub repo, and its default branch. */
export const REPOS = {
  meta: { name: "netrunner", base: "main" },
  engine: { name: "netrunner-engine", base: "master" },
  cards: { name: "netrunner-cards-data", base: "master" },
  cr: { name: "netrunner-comprehensive-rules-data", base: "master" },
  game: { name: "netrunner-game", base: "master" },
};
const ALIASES = { netrunner: "meta", "netrunner-engine": "engine", "netrunner-game": "game", "netrunner-cards-data": "cards", "netrunner-comprehensive-rules-data": "cr" };

/** A "seat leak" mark (filed under its area), a fix-now mark, or a seat-view-checker verdict that nothing leaks. */
export const LEAK_VERDICT = [
  /(?<!\b(?:not|no|never)\s+(?:\w+\s+){0,2})\b(?:fix[- ]now|seat[- ]leak)\b/i,
  /seat-view-checker\b[^|\n]*?\b(?:no leak|nothing leaks|does not leak|doesn't leak|not a leak|leaks nothing)\b/i,
];

// ---------------------------------------------------------------- parsing

/** `engine#1199` or `netrunner-engine#1199` as { repo, number }. */
export function parsePrRef(ref) {
  const m = /^([\w-]+)#(\d+)$/.exec(ref.trim());
  const repo = m && (REPOS[m[1].toLowerCase()] ? m[1].toLowerCase() : ALIASES[m[1].toLowerCase()]);
  if (!repo) throw new Error(`not a PR: ${ref} (write <repo>#<n>, the repo one of ${Object.keys(REPOS).join(", ")})`);
  return { repo, number: Number(m[2]) };
}

/**
 * A plan's PR cell, such as "cards #341 (`v1.148.6`), engine #1193, #1194
 * (`v1.148.36`), game #397", as PRs and the tag each repo released.
 */
export function parsePrCell(cell) {
  const prs = [];
  const tags = {};
  let repo = null;
  for (const m of cell.matchAll(/\b(meta|netrunner-engine|netrunner-game|netrunner-cards-data|netrunner|engine|game|cards|cr(?=\s*#))\b|#(\d+)|`(v[\w.-]+)`/gi)) {
    if (m[1]) repo = REPOS[m[1].toLowerCase()] ? m[1].toLowerCase() : ALIASES[m[1].toLowerCase()];
    else if (m[2]) {
      if (!repo) throw new Error(`the PR cell names #${m[2]} before any repo: ${cell}`);
      prs.push({ repo, number: Number(m[2]) });
    } else if (m[3]) {
      if (!repo) throw new Error(`the PR cell names ${m[3]} before any repo: ${cell}`);
      tags[repo] = m[3];
    }
  }
  return { prs, tags };
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const plain = (cell) => cell.replace(/~~|\*\*/g, "").trim();

/** The PR cell of the row whose first cell is `slice`, in a plan's Markdown. */
export function sliceCell(plan, slice) {
  const lines = plan.split("\n");
  const at = lines.findIndex((l) => l.startsWith("|") && plain(cells(l)[0]) === slice);
  if (at < 0) throw new Error(`no row for slice "${slice}" in the plan`);
  let sep = at;
  while (sep > 0 && !/^\|\s*:?-{3}/.test(lines[sep])) sep--;
  const header = cells(lines[sep - 1] ?? "");
  const col = header.findIndex((h) => /^PRs?$/i.test(plain(h)));
  if (sep <= 0 || col < 0) throw new Error(`slice "${slice}": its table has no PR column`);
  return cells(lines[at])[col] ?? "";
}

/** The text under `## <heading>`, without HTML comments, or null when absent. */
export function section(body, heading) {
  const lines = (body ?? "").replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "").split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

/**
 * The rows of a "Found, not fixed" section: each table row, each list item
 * with its indented lines, and each other paragraph.
 */
export function findingRows(text) {
  const rows = [];
  let cur = null;
  let lastTableRow = null;
  for (const line of (text ?? "").split("\n")) {
    if (/^\s*\|/.test(line)) {
      cur = null;
      // A separator row makes the row above it the table's header, not a finding.
      if (/^\s*\|\s*:?-{3}/.test(line)) {
        if (typeof rows.at(-1) === "string" && rows.at(-1) === lastTableRow) rows.pop();
      } else rows.push((lastTableRow = line.trim()));
      continue;
    } else if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line) && !/^\s{2,}/.test(line)) {
      cur = { text: line.trim() };
      rows.push(cur);
    } else if (!line.trim()) {
      cur = null;
    } else if (cur) {
      cur.text += ` ${line.trim()}`;
    } else {
      cur = { text: line.trim() };
      rows.push(cur);
    }
  }
  return rows.map((r) => (typeof r === "string" ? r : r.text));
}

/**
 * A sentence that says there is no such finding, such as "No finding is a
 * hidden-information leak (CR 10.2.2a)." or "- No hidden-information leak
 * (CR 10.2.2a) was found.": its subject, right after "No" or "None", is a
 * finding, a row or a leak. A paragraph or list item is read sentence by
 * sentence; a table row is always a finding, and so is a sentence that goes
 * on past a colon, a semicolon or ", but" to name something.
 */
export const NO_FINDING = /^(?:[-*+]\s+|\d+[.)]\s+)?(?:no|none(?:\s+of\s+(?:the|these|them))?)\s+(?:[\w-]+\s+)?(?:findings?|rows?|leaks?)(?![\w-])/i;

/** The "Found, not fixed" rows that cite CR 10.2.2a with neither a mark nor a no-leak verdict. */
export function unjudgedLeaks(body) {
  return findingRows(section(body, "Found, not fixed"))
    .filter((row) => (row.startsWith("|") ? [row] : row.split(/(?<=[.!?])\s+(?=[A-Z])/))
      .some((part) => /\b10\.2\.2a\b/.test(part) && (row.startsWith("|") || !NO_FINDING.test(part) || /[:;]|,\s*but\b/.test(part))))
    .filter((row) => !LEAK_VERDICT.some((re) => re.test(row)));
}

/**
 * The steps of a workflow's one job, from its YAML: name, uses, with, env,
 * run. Only the shapes the pr-body workflows use: block scalars (`|`), maps
 * of scalars, and full-line comments.
 */
export function workflowSteps(yaml) {
  const lines = yaml.replace(/\r/g, "").split("\n");
  const indent = (l) => l.match(/^ */)[0].length;
  const at = lines.findIndex((l) => /^\s*steps:\s*$/.test(l));
  if (at < 0) throw new Error("the workflow has no steps");
  const content = (i) => lines[i] !== undefined && lines[i].trim() && !lines[i].trim().startsWith("#");
  let i = at + 1;
  while (i < lines.length && !content(i)) i++;
  const itemIndent = indent(lines[i] ?? "");
  const steps = [];

  // Parses `key: value` lines at `keyIndent` from line i; returns [map, next i].
  function map(start, keyIndent) {
    const out = {};
    let j = start;
    while (j < lines.length) {
      if (!content(j)) { j++; continue; }
      const l = lines[j];
      const ind = indent(l);
      if (ind < keyIndent) break;
      if (ind > keyIndent) throw new Error(`workflow line ${j + 1}: unexpected indent`);
      const m = /^\s*([\w-]+):\s*(.*)$/.exec(l);
      if (!m) break;
      const [, key, value] = m;
      j++;
      if (/^[|>][-+]?$/.test(value)) {
        const block = [];
        let blockIndent = null;
        while (j < lines.length && (!lines[j].trim() || indent(lines[j]) > keyIndent)) {
          if (lines[j].trim() && blockIndent === null) blockIndent = indent(lines[j]);
          block.push(lines[j]);
          j++;
        }
        while (block.length && !block.at(-1).trim()) block.pop();
        out[key] = block.map((b) => b.slice(blockIndent ?? 0)).join("\n") + (value.endsWith("-") ? "" : "\n");
      } else if (value === "") {
        let k = j;
        while (k < lines.length && !content(k)) k++;
        if (k < lines.length && indent(lines[k]) > keyIndent) [out[key], j] = map(k, indent(lines[k]));
        else out[key] = "";
      } else {
        out[key] = value.replace(/^(["'])(.*)\1$/, "$2");
      }
    }
    return [out, j];
  }

  while (i < lines.length) {
    if (!content(i)) { i++; continue; }
    const l = lines[i];
    if (indent(l) < itemIndent) break;
    if (indent(l) !== itemIndent || !l.trim().startsWith("- ")) throw new Error(`workflow line ${i + 1}: expected a step`);
    lines[i] = l.replace("- ", "  ");
    const [step, next] = map(i, itemIndent + 2);
    lines[i] = l;
    steps.push(step);
    i = next;
  }
  return steps;
}

/** `text` with each `${{ expr }}` replaced from `values`; an unknown one throws. */
export function substitute(text, values) {
  return String(text ?? "").replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_, expr) => {
    if (!(expr in values)) throw new Error(`slice-check cannot fill \${{ ${expr} }}`);
    return values[expr];
  });
}

// ---------------------------------------------------------------- GitHub

function gh(args, { json = true, allowFail = false } = {}) {
  const r = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`gh ${args.join(" ")}: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  }
  return json ? JSON.parse(r.stdout || "null") : r.stdout;
}

const repoPath = (repo) => `repos/${OWNER}/${REPOS[repo].name}`;

/** A file at `ref` on GitHub, or null when it is not there. */
function ghFile(repo, path, ref) {
  return gh(["api", "-H", "Accept: application/vnd.github.raw", `${repoPath(repo)}/contents/${path}?ref=${ref}`], { json: false, allowFail: true });
}

/** True when commit `a` is `b` or an ancestor of it, on GitHub. */
function contains(repo, b, a) {
  const r = gh(["api", `${repoPath(repo)}/compare/${a}...${b}`, "--jq", ".status"], { json: false }).trim();
  return r === "ahead" || r === "identical";
}

function readPr({ repo, number }) {
  const pr = gh(["pr", "view", String(number), "-R", `${OWNER}/${REPOS[repo].name}`, "--json", "state,mergeCommit,headRefOid,baseRefName,body,statusCheckRollup,author"]);
  const files = gh(["api", `${repoPath(repo)}/pulls/${number}/files`, "--paginate", "--jq", ".[].filename"], { json: false }).split("\n").filter(Boolean);
  return { ...pr, files };
}

function requiredChecks(repo, base) {
  const rules = gh(["api", `${repoPath(repo)}/rules/branches/${base}`], { allowFail: true }) ?? [];
  return rules.filter((r) => r.type === "required_status_checks").flatMap((r) => r.parameters.required_status_checks.map((c) => c.context));
}

// ---------------------------------------------------------------- checks

/** State and required checks of one PR, as [ok, text]. */
export function prStateItem(pr, required) {
  const label = pr.state === "MERGED" ? "merged" : `state ${pr.state}, not merged`;
  const rollup = pr.statusCheckRollup ?? [];
  const outcome = (name) => {
    const hits = rollup.filter((c) => (c.name ?? c.context) === name);
    if (!hits.length) return "missing";
    // A check that ran more than once (pr-body after each body edit): the latest run.
    const when = (c) => c.completedAt || c.startedAt || "";
    const c = hits.reduce((a, b) => (when(b) >= when(a) ? b : a));
    return (c.conclusion ?? c.state ?? c.status ?? "").toUpperCase();
  };
  const bad = required.map((n) => [n, outcome(n)]).filter(([, o]) => !["SUCCESS", "NEUTRAL", "SKIPPED"].includes(o));
  const checks = required.length
    ? bad.length ? `required checks not passed: ${bad.map(([n, o]) => `${n} ${o.toLowerCase()}`).join(", ")}` : `required checks passed (${required.join(", ")})`
    : "its repo requires no checks";
  return [pr.state === "MERGED" && !bad.length, `${label}; ${checks}`];
}

/**
 * Runs the repo's pr-body workflow, from its default branch today, on the
 * PR's body today, as [ok, text]. Steps run as written; a checkout step
 * fetches the files it names; `${{ }}` values come from the PR.
 */
export function runPrBodyWorkflow({ repo, number }, pr, { ghFileFn = ghFile, token } = {}) {
  const base = REPOS[repo].base;
  const yaml = ghFileFn(repo, ".github/workflows/pr-body.yml", base);
  if (yaml === null) return [true, `no pr-body workflow in ${REPOS[repo].name}; body not checked`];
  const work = mkdtempSync(join(tmpdir(), "slice-check-"));
  const runnerTemp = join(work, "runner-temp");
  mkdirSync(runnerTemp);
  try {
    const values = {
      "github.token": token ?? gh(["auth", "token"], { json: false }).trim(),
      "github.event.pull_request.number": String(number),
      "github.event.pull_request.body": pr.body ?? "",
      "github.event.pull_request.base.sha": base,
    };
    const said = [];
    for (const step of workflowSteps(yaml)) {
      if (step.uses) {
        if (!/^actions\/checkout@/.test(step.uses)) return [false, `cannot run the step "${step.name ?? step.uses}"`];
        const files = String(step.with?.["sparse-checkout"] ?? "").split("\n").map((f) => f.trim()).filter(Boolean);
        if (!files.length) return [false, "a checkout step with no sparse-checkout: slice-check fetches only named files"];
        for (const f of files) {
          const text = ghFileFn(repo, f, base);
          if (text === null) return [false, `${f} is not on ${base}`];
          const to = join(work, step.with.path ?? ".", f);
          mkdirSync(dirname(to), { recursive: true });
          writeFileSync(to, text);
        }
        continue;
      }
      if (!step.run) continue;
      const env = { ...process.env, GITHUB_REPOSITORY: `${OWNER}/${REPOS[repo].name}`, RUNNER_TEMP: runnerTemp };
      for (const [k, v] of Object.entries(step.env ?? {})) env[k] = substitute(v, values);
      const script = join(work, "step.sh");
      writeFileSync(script, substitute(step.run, values));
      const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", script], { cwd: work, env, encoding: "utf8" });
      const out = `${r.stdout}${r.stderr}`.trim();
      if (r.status !== 0) return [false, `"${step.name}" fails on today's body:\n${out.split("\n").map((l) => `        ${l}`).join("\n")}`];
      // What a passing step says is its own last line of output. gh writes
      // hints to stderr (`gh event listen ...`), which are not the check's.
      const last = r.stdout.trim().split("\n").at(-1);
      if (last) said.push(last);
    }
    return [true, `today's body passes ${REPOS[repo].name}'s pr-body workflow${said.length ? ` (${said.join(" ")})` : ""}`];
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The pins as status.sh --pins reads them from origin: { "game.engine": "v…", … }. */
function pinsFromStatus() {
  const r = spawnSync("bash", [join(meta, ".claude/skills/sync/status.sh"), "--pins"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`status.sh --pins failed: ${(r.stderr || r.stdout).trim()}`);
  return Object.fromEntries(r.stdout.split("\n").map((l) => /^([\w.]+)=(\S+)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
}

// ---------------------------------------------------------------- main

function parseArgs(argv) {
  const prs = [];
  const tags = {};
  let slice = null;
  let plan = join(meta, "docs/plans/cr-audit-standardization-program.md");
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--slice") slice = argv[++i];
    else if (a === "--plan") plan = argv[++i];
    else if (a === "--tag") {
      const m = /^([\w-]+)=(\S+)$/.exec(argv[++i] ?? "");
      const repo = m && (REPOS[m[1]] ? m[1] : ALIASES[m[1]]);
      if (!repo) throw new Error("--tag takes <repo>=<tag>, as engine=v1.148.39");
      tags[repo] = m[2];
    } else if (a === "-h" || a === "--help") {
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0]);
      process.exit(0);
    } else prs.push(parsePrRef(a));
  }
  if (slice) {
    const fromPlan = parsePrCell(sliceCell(readFileSync(plan, "utf8"), slice));
    prs.push(...fromPlan.prs);
    for (const [k, v] of Object.entries(fromPlan.tags)) tags[k] ??= v;
  }
  if (!prs.length) throw new Error("name the slice's PRs (engine#1199 game#400) or --slice <id>");
  return { prs, tags, slice };
}

function main() {
  const { prs, tags, slice } = parseArgs(process.argv.slice(2));
  const results = [];
  const item = (ok, what, text) => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${what}: ${text}`);
  };
  const guard = (what, fn) => {
    try { fn(); } catch (e) { item(false, what, e.message); }
  };
  const name = ({ repo, number }) => `${repo}#${number}`;
  console.log(`slice-check${slice ? ` ${slice}` : ""}: ${prs.map(name).join(", ")}${Object.keys(tags).length ? `; tags ${Object.entries(tags).map(([r, t]) => `${r} ${t}`).join(", ")}` : ""}`);

  const read = new Map();
  for (const ref of prs) {
    guard(name(ref), () => {
      const pr = readPr(ref);
      read.set(name(ref), pr);
      const [stateOk, stateText] = prStateItem(pr, requiredChecks(ref.repo, pr.baseRefName));
      item(stateOk, `${name(ref)} state`, stateText);
      // The workflow's job skips a Bot's PR (Dependabot), so CI never checks its body.
      const [bodyOk, bodyText] = pr.author?.is_bot ? [true, "a Bot's PR: its repo's pr-body workflow skips it"] : runPrBodyWorkflow(ref, pr);
      item(bodyOk, `${name(ref)} body`, bodyText);
      const leaks = unjudgedLeaks(pr.body);
      item(!leaks.length, `${name(ref)} 10.2.2a rows`, leaks.length
        ? `${leaks.length} "Found, not fixed" row(s) cite CR 10.2.2a with no "seat leak" or fix-now mark or seat-view-checker verdict that nothing leaks:\n${leaks.map((l) => `        ${l.slice(0, 200)}`).join("\n")}`
        : 'every "Found, not fixed" row that cites CR 10.2.2a is marked a seat leak or fix-now, or judged not to leak (or none cites it)');
    });
  }

  const byRepo = (repo) => prs.filter((p) => p.repo === repo);
  for (const repo of ["engine", "cards"]) {
    const mine = byRepo(repo);
    if (!tags[repo]) {
      if (!mine.length) continue;
      const releasing = repo === "engine" ? /^src\// : /^data\//;
      const changed = mine.filter((p) => read.get(name(p))?.files.some((f) => releasing.test(f)));
      item(!changed.length, `${repo} release`, changed.length
        ? `${changed.map(name).join(", ")} change ${repo === "engine" ? "src/" : "data/"}, but no ${repo} tag is named: name the release that carries them (--tag ${repo}=<tag>)`
        : `no release needed: no ${repo === "engine" ? "src/" : "data/"} change`);
      continue;
    }
    const tag = tags[repo];
    guard(`${repo} ${tag}`, () => {
      gh(["api", `${repoPath(repo)}/commits/${tag}`, "--jq", ".sha"], { json: false });
      const onBase = contains(repo, REPOS[repo].base, tag);
      item(onBase, `${repo} ${tag}`, onBase ? `a commit on ${REPOS[repo].base}` : `NOT on ${REPOS[repo].base}: tag the release PR's merge commit`);
      const missing = mine.filter((p) => !read.get(name(p))?.mergeCommit?.oid || !contains(repo, tag, read.get(name(p)).mergeCommit.oid));
      item(!missing.length, `${repo} ${tag}`, missing.length ? `does not contain ${missing.map(name).join(", ")}` : `contains ${mine.map(name).join(", ") || "(no PR of this repo named)"}`);
    });
  }

  if (tags.engine || tags.cards) {
    guard("pins", () => {
      const pins = pinsFromStatus();
      const want = [];
      if (tags.engine) want.push(["engine", tags.engine, "game.engine", "the game"]);
      if (tags.cards) want.push(["cards", tags.cards, "engine.cards", "the engine"], ["cards", tags.cards, "game.cards", "the game"]);
      for (const [repo, tag, key, who] of want) {
        const pin = pins[key];
        if (!pin) { item(false, `${key} pin`, "status.sh --pins printed no such pin"); continue; }
        const ok = contains(repo, pin, tag);
        item(ok, `${key} pin`, ok ? `${who} pins ${repo} ${pin} on origin, which contains ${tag}` : `${who} pins ${repo} ${pin} on origin, which does not contain ${tag}: pin it`);
      }
    });
  }

  const failed = results.filter((ok) => !ok).length;
  console.log(`== ${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`slice-check: ${e.message}`); process.exit(2); }
}
