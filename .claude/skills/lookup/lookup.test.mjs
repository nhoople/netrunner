// Real lookup queries against an engine checkout whose vendor/ holds the
// pinned CR and card data. The Skill check workflow checks the engine out at
// the README pin, runs its `npm run prepare-data`, and runs this file.
//
//   LOOKUP_ENGINE=<engine checkout> node --test .claude/skills/lookup/
//
// Without LOOKUP_ENGINE it reads the main checkout's netrunner-engine/.
// A missing or empty vendor/ fails; it is never skipped.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// The main checkout's folder, also from a meta worktree (which holds no engine).
const common = spawnSync("git", ["-C", here, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
const workspace = common.status === 0 ? dirname(common.stdout.trim()) : join(here, "../../..");
const engine = resolve(process.env.LOOKUP_ENGINE || join(workspace, "netrunner-engine"));

function lookup(...args) {
  const r = spawnSync(process.execPath, [join(here, "lookup.mjs"), ...args, "--engine", engine], { encoding: "utf8" });
  const said = `lookup ${args.join(" ")} --engine ${engine}\nexit ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
  assert.equal(r.status, 0, `exited non-zero\n${said}`);
  assert.notEqual(r.stdout.trim(), "", `printed nothing\n${said}`);
  // lookup warns when vendor/ is not at the engine's pin; here that is a failure.
  assert.doesNotMatch(r.stderr, /warning/i, `vendor/ is not at the engine's pins\n${said}`);
  return { out: r.stdout, said };
}

test("a CR node prints its number and text at the pinned CR tag", () => {
  const { out, said } = lookup("cr", "1.2.1");
  assert.match(out, /^CR v\S+ · rule 1\.2\.1/, said);
  assert.match(out, /^1\.2\.1 \S/m, said);
});

test("a card prints its printed text, its effect IR and its rulings", () => {
  const { out, said } = lookup("card", "algernon", "--ir", "--rulings");
  assert.match(out, /^Algernon \(algernon\) · cards v\S+/, said);
  assert.match(out, /^Printed text:\n\S/m, said);
  assert.match(out, /^IR:\n\[/m, said);
  assert.match(out, /^Rulings \([1-9]\d*\):/m, said);
});

test("an effect kind lists the cards that use it", () => {
  const { out, said } = lookup("kind", "lose_credits");
  assert.match(out, /^cards v\S+: [1-9]\d* cards? use kind "lose_credits"/, said);
});
