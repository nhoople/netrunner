#!/usr/bin/env node
// Check that every repo path named in .claude/skills/*/SKILL.md and
// .claude/agents/*.md exists: meta paths in this checkout, and paths in the
// four repos at the tags the README pin table names (the game, which has no
// release tags, at its default branch). Skill breaks after another repo moved
// files were found by hand five times (meta #390, #411, #418, #420, #447).
//
//   node .github/scripts/skill-paths.mjs            # check; exit 1 on a missing path
//   node .github/scripts/skill-paths.mjs --pins     # print the pin table as engine=v... lines
//
// The four repos are read from the main meta checkout's folder (CI checks
// them out there; locally they are the main inner checkouts), with
// `git cat-file` at the pinned ref, so their working trees do not matter.
//
// What counts as a path: a `code` span with a "/" between two names and no
// spaces, and a relative Markdown link. Not checked: bare names, URLs, git refs
// (`origin/...`, `claude/...`), and paths starting with "/", "..", "@" or "~".
// A path with a placeholder (`<slug>`, `*`) is checked up to the placeholder.
// A path the repo gitignores (vendor/, test-results/) is generated, not
// checked. NOT_REPO_PATHS lists the rest that are named on purpose.
//
// Test: node --test .github/scripts/

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPOS, mainRoot } from "../../.claude/hooks/sync-check.mjs";

// Named on purpose and not a path at the pins, each with why.
export const NOT_REPO_PATHS = new Map([
  ["data/printed/<slug>.json", "cr-checker: the cards layout before v1.148.0, named as such"],
  ["data/<side>/<type>/<slug>.json", "cr-checker: the cards layout before v1.148.0, named as such"],
  ["rules/", "lookup: a folder inside vendor/cards-data"],
  ["print/printed/", "lookup: a folder inside vendor/cards-data"],
  ["rulings/rulings/", "lookup: a folder inside vendor/cards-data"],
  ["plans/<slug>.md", "plan-status: a path inside docs/"],
  ["plans/done/<slug>.md", "plan-status: a path inside docs/"],
  ["datasets/plans", "plan-status: the status page's data store, not a file"],
  ["datasets/slices", "plan-status: the status page's data store, not a file"],
  ["datasets/findings", "plan-status: the status page's data store, not a file"],
  ["datasets/waiting", "plan-status: the status page's data store, not a file"],
  ["datasets/path", "plan-status: the status page's data store, not a file"],
  ["datasets/weeks", "plan-status: the status page's data store, not a file"],
  ["datasets/known", "plan-status: the status page's data store, not a file"],
  ["datasets/leftovers", "plan-status: the status page's data store, not a file"],
  ["tests/generated/known-failures-by-area.json", "plan-status: read from the engine checkout on master; the README pin's tag has it from the next engine release (TL-known-failures); delete this entry then"],
  ["tests/known-failures/areas.ts", "plan-status: in the engine checkout on master; the README pin's tag has it from the next engine release (TL-known-failures); delete this entry then"],
  ["tests/helpers/game.ts", "test-writer: in the engine checkout on master (engine #1206); the README pin's tag has it from the next engine release (TL-test-quality); delete this entry then"],
  ["tests/blanked/blanked-helpers.ts", "test-writer: in the engine checkout on master (engine #1206); the README pin's tag has it from the next engine release (TL-test-quality); delete this entry then"],
  ["tests/helpers/choices.ts", "test-writer: in the engine checkout on master (engine #1207); the README pin's tag has it from the next engine release (TL-test-quality); delete this entry then"],
  ["tests/baselines/test-cards.json", "test-writer: in the engine checkout on master (engine #1207); the README pin's tag has it from the next engine release (TL-test-quality); delete this entry then"],
  ["data/users/me/check", "plan-status: the status page's data store, not a file"],
  ["files/index.html", "plan-status: the status page's published file"],
  [".claude/worktrees/*", "sync: the app's local worktree folders, never tracked"],
]);

const INNER = REPOS.filter((r) => r.dir !== ".");

function git(cwd, args) {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout || "").trim() };
}

/** engine, cards and CR tags from the README pin table. */
export function readmePins(readme) {
  const pins = {};
  for (const [key, name] of [["engine", "netrunner-engine"], ["cards", "netrunner-cards-data"], ["cr", "netrunner-comprehensive-rules-data"]]) {
    const row = readme.split("\n").find((l) => l.startsWith(`| [${name}]`));
    const tag = row?.match(/\/releases\/tag\/(v[^)\s]+)\)/)?.[1];
    if (!tag) throw new Error(`README.md pin table has no release tag for ${name}`);
    pins[key] = tag;
  }
  return pins;
}

/** Backticked spans and Markdown link targets, outside fenced blocks, with line numbers. */
export function mentions(markdown) {
  const out = [];
  let fenced = false;
  markdown.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) { fenced = !fenced; return; }
    if (fenced) return;
    for (const m of line.matchAll(/`([^`]+)`/g)) out.push({ token: m[1], link: false, line: i + 1 });
    for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) out.push({ token: m[1], link: true, line: i + 1 });
  });
  return out;
}

/** The path a code span names, cut before any placeholder, or null if it names none. */
export function pathOf(token) {
  const bare = token.replace(/\/+$/, "");
  // A bare name (`summary.json`, `shots/`) is ambiguous: an output file, or one beside the skill.
  if (/\s/.test(token) || token.includes("://") || !bare.includes("/")) return null;
  if (/^(\/|\.\.|@|~|\$|-)/.test(token) || /^(origin|claude)\//.test(token)) return null;
  const parts = bare.split("/");
  const cut = parts.findIndex((p) => /[<>*{}[\]]/.test(p));
  const kept = cut < 0 ? parts : parts.slice(0, cut);
  return kept.length ? kept.join("/") : null;
}

/** Resolves each repo's ref: the README pin, or the game's default branch. */
export function repoRefs(root, pins) {
  const want = { "netrunner-engine": pins.engine, "netrunner-cards-data": pins.cards, "netrunner-comprehensive-rules-data": pins.cr };
  return INNER.map((r) => {
    const path = join(root, r.dir);
    if (!git(path, ["rev-parse", "--git-dir"]).ok) throw new Error(`No ${r.name} checkout at ${path}`);
    const tag = want[r.name];
    const candidates = tag ? [`refs/tags/${tag}`] : [`refs/remotes/origin/${r.base}`, `refs/heads/${r.base}`];
    const ref = candidates.find((c) => git(path, ["rev-parse", "-q", "--verify", `${c}^{commit}`]).ok);
    if (!ref) throw new Error(`${r.name} has no ${tag ? `tag ${tag} (git -C ${r.dir} fetch --tags)` : `${r.base} branch`}`);
    return { ...r, path, ref, label: tag ?? r.base };
  });
}

const inRepo = (repo, p) => git(repo.path, ["cat-file", "-e", `${repo.ref}:${p}`]).ok;
// Also as a folder: a folder-only pattern (`public/play/`) matches a missing
// folder only with the slash, and in CI the folder is never built.
const ignored = (dir, p) => [p, `${p}/`].some((q) => git(dir, ["check-ignore", "-q", "--no-index", q]).ok);

/** Where a path named in a skill lives, or why it is not checked, or null if it is missing. */
export function locate(path, { meta, repos }) {
  const [first, ...rest] = path.split("/");
  const repo = repos.find((r) => r.dir === first);
  if (repo) {
    const p = rest.join("/");
    if (!p || inRepo(repo, p)) return `${repo.name}@${repo.label}`;
    if (ignored(repo.path, p)) return "generated";
    return null;
  }
  if (existsSync(join(meta, path))) return "meta";
  const hit = repos.find((r) => inRepo(r, path));
  if (hit) return `${hit.name}@${hit.label}`;
  if (ignored(meta, path) || repos.some((r) => ignored(r.path, path))) return "generated";
  return null;
}

export function skillFiles(meta) {
  const files = [];
  const skills = join(meta, ".claude/skills");
  for (const d of readdirSync(skills, { withFileTypes: true })) {
    if (d.isDirectory() && existsSync(join(skills, d.name, "SKILL.md"))) files.push(join(skills, d.name, "SKILL.md"));
  }
  const agents = join(meta, ".claude/agents");
  if (existsSync(agents)) for (const f of readdirSync(agents)) if (f.endsWith(".md")) files.push(join(agents, f));
  return files.sort();
}

export function check(meta, { root = mainRoot(meta), notRepoPaths = NOT_REPO_PATHS } = {}) {
  const pins = readmePins(readFileSync(join(meta, "README.md"), "utf8"));
  const repos = repoRefs(root, pins);
  const missing = [];
  const unused = new Set(notRepoPaths.keys());
  let checked = 0;
  for (const file of skillFiles(meta)) {
    const rel = relative(meta, file);
    for (const m of mentions(readFileSync(file, "utf8"))) {
      if (notRepoPaths.has(m.token)) { unused.delete(m.token); continue; }
      if (m.link) {
        if (/^[a-z]+:|^#/.test(m.token)) continue;
        let target;
        try {
          target = resolve(dirname(file), decodeURI(m.token.split("#")[0]));
        } catch {
          missing.push(`${rel}:${m.line}: link ${m.token} is not a valid relative link`);
          continue;
        }
        checked += 1;
        if (!existsSync(target)) missing.push(`${rel}:${m.line}: link ${m.token} (no ${relative(meta, target)})`);
        continue;
      }
      const path = pathOf(m.token);
      if (!path) continue;
      checked += 1;
      if (!locate(path, { meta, repos })) {
        missing.push(`${rel}:${m.line}: \`${m.token}\` is not in meta or in ${repos.map((r) => `${r.name}@${r.label}`).join(", ")}`);
      }
    }
  }
  // An entry nothing names any more would hide a later mistake: drop it.
  const stale = [...unused].map((t) => `NOT_REPO_PATHS lists \`${t}\`, which no skill or agent names now; delete it`);
  return { pins, repos, checked, missing, stale };
}

function main() {
  const meta = git(process.cwd(), ["rev-parse", "--show-toplevel"]).out || process.cwd();
  if (process.argv.includes("--pins")) {
    for (const [k, v] of Object.entries(readmePins(readFileSync(join(meta, "README.md"), "utf8")))) console.log(`${k}=${v}`);
    return 0;
  }
  const r = check(meta);
  console.log(`Skill paths: ${r.checked} paths in ${skillFiles(meta).length} files, against ${r.repos.map((x) => `${x.name}@${x.label}`).join(", ")}`);
  for (const line of [...r.missing, ...r.stale]) console.log(`  ${line}`);
  if (r.missing.length || r.stale.length) {
    console.log("A skill or agent names a path that is not there. Fix the path in the Markdown; if it is named on purpose and is not a repo path, add it to NOT_REPO_PATHS with why.");
    return 1;
  }
  console.log("  all present");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
}
