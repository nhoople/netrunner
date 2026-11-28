// The LSP nudge: run with `node --test .claude/hooks/`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "lsp-nudge.mjs");
// The hook counts nudges per session in the temp folder: give it its own.
const TMP = mkdtempSync(join(tmpdir(), "lsp-nudge-"));
const META = "/w/netrunner";
let sessions = 0;

function run(tool, toolInput, { cwd = META, session = `s${++sessions}` } = {}) {
  const input = { session_id: session, tool_name: tool, tool_input: toolInput, cwd };
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: "utf8", env: { ...process.env, TMPDIR: TMP } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : null;
}
const bash = (command, opts) => run("Bash", { command }, opts);
const grep = (toolInput, opts) => run("Grep", toolInput, opts);

test("a Grep for a TypeScript symbol in the engine or game names the symbol and the LSP tool", () => {
  const msg = grep({ pattern: "queryLegality", path: `${META}/netrunner-engine/src` });
  assert.match(msg ?? "", /`queryLegality` looks like a TypeScript symbol/);
  assert.match(msg, /select:LSP/);
  assert.match(msg, /`cd netrunner-engine`/);
  assert.match(grep({ pattern: "\\bRunState\\b" }, { cwd: `${META}/netrunner-game` }) ?? "", /`RunState`.*`cd netrunner-game`/);
});

test("a grep or rg in Bash for a TypeScript symbol in the engine or game is nudged", () => {
  assert.match(bash("grep -rn applyAction netrunner-engine/src | head") ?? "", /`applyAction`/);
  assert.match(bash('rg -n "buildEffect" src', { cwd: `${META}/netrunner-engine` }) ?? "", /`buildEffect`/);
  assert.match(bash("cd netrunner-game && git grep -n seatSnapshot") ?? "", /`seatSnapshot`.*`cd netrunner-game`/);
});

test("stays quiet for effect kinds, plain words, non-TypeScript files, other repos and other tools", () => {
  assert.equal(grep({ pattern: "trash_program", path: `${META}/netrunner-engine` }), null);
  assert.equal(grep({ pattern: "rezzed", path: `${META}/netrunner-engine` }), null);
  assert.equal(grep({ pattern: "queryLegality", path: `${META}/netrunner-engine`, glob: "*.json" }), null);
  assert.equal(grep({ pattern: "queryLegality", path: `${META}/netrunner-engine/README.md` }), null);
  assert.equal(grep({ pattern: "queryLegality", path: `${META}/docs` }), null);
  assert.equal(bash("grep -rn queryLegality docs"), null);
  assert.equal(bash("grep -rn gain_credits netrunner-cards-data/data"), null);
  assert.equal(bash("grep -rn queryLegality netrunner-engine --include=*.md"), null);
  assert.equal(bash("ls netrunner-engine/src/queryLegality"), null);
  assert.equal(run("Read", { file_path: `${META}/netrunner-engine/src/index.ts` }), null);
});

test("nudges on the first symbol search of a session, then every tenth", () => {
  const nudged = Array.from({ length: 21 }, () => bash("grep -rn applyAction netrunner-engine", { session: "cadence" }) !== null);
  assert.deepEqual(
    nudged.flatMap((n, i) => (n ? [i] : [])),
    [0, 10, 20],
  );
  // Another session keeps its own count.
  assert.notEqual(bash("grep -rn applyAction netrunner-engine", { session: "other" }), null);
});
