// Tests for skill-paths.mjs, on a throwaway workspace of git repos.
// Run: node --test .github/scripts/

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check, mentions, pathOf, readmePins } from "./skill-paths.mjs";

const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function repo(path, base, files) {
  mkdirSync(path, { recursive: true });
  git(path, "init", "-q", "-b", base);
  git(path, "config", "user.email", "test@example.com");
  git(path, "config", "user.name", "test");
  for (const [f, text] of Object.entries(files)) write(join(path, f), text);
  git(path, "add", "-A");
  git(path, "commit", "-q", "-m", "init");
}

const README = `| Repository | Role | Current pin |
| --- | --- | --- |
| [netrunner-engine](https://github.com/x/netrunner-engine) | engine | [\`v1.0.0\`](https://github.com/x/netrunner-engine/releases/tag/v1.0.0) |
| [netrunner-cards-data](https://github.com/x/netrunner-cards-data) | cards | [\`v2.0.0\`](https://github.com/x/netrunner-cards-data/releases/tag/v2.0.0) |
| [netrunner-comprehensive-rules-data](https://github.com/x/netrunner-comprehensive-rules-data) | CR | [\`v26.03\`](https://github.com/x/netrunner-comprehensive-rules-data/releases/tag/v26.03) |
| [netrunner-game](https://github.com/x/netrunner-game) | game | Pins engine \`v1.0.0\` |
`;

const SKILL = `---
name: demo
---
Read \`netrunner-engine/src/rules.ts\` and the game's \`src/match/match.ts\`.
Data is in \`netrunner-engine/vendor/cr-data/nodes.json\` (fetched, gitignored), and the client in \`public/play/\`, never built here.
Printed text: \`netrunner-cards-data/data/print/printed/<slug>.json\`.
See [how we work](../../../docs/how-we-work.md) and \`origin/<base>\`, \`summary.json\`, \`/play/\`.
\`\`\`
node netrunner-engine/src/not-checked-in-a-fence.ts
\`\`\`
`;

/** A workspace whose skill and agent paths all exist at the pins. */
function workspace() {
  const ws = mkdtempSync(join(tmpdir(), "skill-paths-"));
  repo(ws, "main", {
    "README.md": README,
    "docs/how-we-work.md": "x\n",
    ".claude/skills/demo/SKILL.md": SKILL,
    ".claude/agents/checker.md": "Reads `tests/match/match.test.ts`.\n",
    ".gitignore": "/netrunner-engine/\n/netrunner-cards-data/\n/netrunner-comprehensive-rules-data/\n/netrunner-game/\n",
  });
  const engine = join(ws, "netrunner-engine");
  repo(engine, "master", { "src/rules.ts": "x\n", ".gitignore": "vendor/\n" });
  git(engine, "tag", "v1.0.0");
  // After the pin the file moves: the check reads the tag, not the working tree.
  git(engine, "mv", "src/rules.ts", "src/moved.ts");
  git(engine, "commit", "-q", "-m", "move");
  const cards = join(ws, "netrunner-cards-data");
  repo(cards, "master", { "data/print/printed/sure-gamble.json": "{}\n" });
  git(cards, "tag", "v2.0.0");
  repo(join(ws, "netrunner-comprehensive-rules-data"), "master", { "data/nodes.json": "[]\n" });
  git(join(ws, "netrunner-comprehensive-rules-data"), "tag", "v26.03");
  repo(join(ws, "netrunner-game"), "master", { "src/match/match.ts": "x\n", "tests/match/match.test.ts": "x\n", ".gitignore": "public/play/\n" });
  return ws;
}

const none = new Map();

test("every path named in the skills and agents is found at the pins", () => {
  const ws = workspace();
  try {
    const r = check(ws, { notRepoPaths: none });
    assert.deepEqual(r.missing, []);
    assert.deepEqual(r.stale, []);
    assert.equal(r.checked, 7);
    assert.deepEqual(r.pins, { engine: "v1.0.0", cards: "v2.0.0", cr: "v26.03" });
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("a renamed path in a SKILL.md fails, naming the file and line", () => {
  const ws = workspace();
  try {
    const skill = join(ws, ".claude/skills/demo/SKILL.md");
    writeFileSync(skill, readFileSync(skill, "utf8").replace("netrunner-engine/src/rules.ts", "netrunner-engine/src/moved.ts"));
    const r = check(ws, { notRepoPaths: none });
    assert.equal(r.missing.length, 1);
    assert.match(r.missing[0], /^\.claude\/skills\/demo\/SKILL\.md:4: `netrunner-engine\/src\/moved\.ts` is not in meta or in netrunner-engine@v1\.0\.0/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("a path an agent names that moved in the game fails", () => {
  const ws = workspace();
  try {
    git(join(ws, "netrunner-game"), "mv", "tests/match/match.test.ts", "tests/match/host.test.ts");
    git(join(ws, "netrunner-game"), "commit", "-q", "-m", "move");
    const r = check(ws, { notRepoPaths: none });
    assert.deepEqual(r.missing, ["\.claude/agents/checker.md:1: `tests/match/match.test.ts` is not in meta or in netrunner-engine@v1.0.0, netrunner-cards-data@v2.0.0, netrunner-comprehensive-rules-data@v26.03, netrunner-game@master"]);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("a broken relative link fails", () => {
  const ws = workspace();
  try {
    rmSync(join(ws, "docs/how-we-work.md"));
    const r = check(ws, { notRepoPaths: none });
    assert.equal(r.missing.length, 1);
    assert.match(r.missing[0], /SKILL\.md:7: link \.\.\/\.\.\/\.\.\/docs\/how-we-work\.md \(no docs\/how-we-work\.md\)/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("a skip-list entry no skill names any more is reported", () => {
  const ws = workspace();
  try {
    const r = check(ws, { notRepoPaths: new Map([["data/gone/<slug>.json", "old layout"]]) });
    assert.deepEqual(r.stale, ["NOT_REPO_PATHS lists `data/gone/<slug>.json`, which no skill or agent names now; delete it"]);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("a pin tag missing from the repo is an error, not a pass", () => {
  const ws = workspace();
  try {
    git(join(ws, "netrunner-cards-data"), "tag", "-d", "v2.0.0");
    assert.throws(() => check(ws, { notRepoPaths: none }), /netrunner-cards-data has no tag v2\.0\.0/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("pathOf keeps repo paths and cuts placeholders", () => {
  assert.equal(pathOf("netrunner-engine/src"), "netrunner-engine/src");
  assert.equal(pathOf("data/rules/<side>/<type>/<slug>.json"), "data/rules");
  assert.equal(pathOf("client/src/"), "client/src");
  for (const t of ["summary.json", "shots/", "/play/", "../upstream", "origin/<base>", "claude/*", "@axe-core/playwright", "git -C x show", "https://x/y", "<tag>:data/x"]) {
    assert.equal(pathOf(t), null, t);
  }
});

test("mentions skips fenced blocks", () => {
  const found = mentions("a `x/y` b\n```\n`p/q`\n```\n[l](../z.md)\n").map((m) => m.token);
  assert.deepEqual(found, ["x/y", "../z.md"]);
});

test("readmePins fails when a row has no release tag", () => {
  assert.throws(() => readmePins(README.replace(/\[`v26\.03`\]\([^)]+\)/, "`v26.03`")), /no release tag for netrunner-comprehensive-rules-data/);
});
