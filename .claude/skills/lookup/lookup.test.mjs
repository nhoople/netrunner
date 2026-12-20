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
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// The main checkout's folder, also from a meta worktree (which holds no engine).
const common = spawnSync("git", ["-C", here, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
const workspace = common.status === 0 ? dirname(common.stdout.trim()) : join(here, "../../..");
const engine = resolve(process.env.LOOKUP_ENGINE || join(workspace, "netrunner-engine"));

function lookup(...args) {
  return lookupIn(engine, ...args);
}

function lookupIn(engineDir, ...args) {
  const r = spawnSync(process.execPath, [join(here, "lookup.mjs"), ...args, "--engine", engineDir], { encoding: "utf8" });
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

// A made-up engine folder whose vendor/ holds one card with two rulings, as
// cards writes them from TL-rulings-2 on: each with its source and verified mark.
test("each ruling prints its number, source, verified mark and a cut follow-up", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-rulings-"));
  try {
    const cards = join(root, "vendor", "cards-data");
    const put = (path, value) => {
      mkdirSync(dirname(join(cards, path)), { recursive: true });
      writeFileSync(join(cards, path), JSON.stringify(value));
    };
    put("PIN.json", { tag: "v0.0.0" });
    put("rules/pool.json", {});
    put("rules/corp/agenda/.keep.json", {});
    put("rules/runner/hardware/simulchip.json", { id: "simulchip", title: "Simulchip", side: "runner", type: "hardware" });
    put("print/printed/simulchip.json", { text: "Install a program." });
    put("rulings/ruling-sources.json", [
      { id: "nsg_rules_team", name: "Null Signal Games Rules Team" },
      { id: "uprising_release_notes", name: "Uprising Release Notes", url: "https://example.org/uprising.pdf" },
    ]);
    put("rulings/rulings/simulchip.json", {
      cardId: "simulchip",
      rulings: [
        { dateUpdate: "2024-01-01", rulesTeamVerified: true, source: "rules_team", sourceIds: ["nsg_rules_team"], text: "It does." },
        {
          dateUpdate: "2020-03-09",
          rulesTeamVerified: false,
          source: "release_notes",
          sourceIds: ["uprising_release_notes"],
          followUpCut: true,
          question: "#### Uprising Release Notes\nDoes it?",
          answer: "No.\n\nAnd if it is facedown?",
        },
      ],
    });
    const { out, said } = lookupIn(root, "card", "simulchip", "--rulings");
    assert.match(out, /^ {2}1\. 2024-01-01 · rules team: Null Signal Games Rules Team · verified by the rules team$/m, said);
    assert.match(out, /^ {5}It does\.$/m, said);
    assert.match(
      out,
      /^ {2}2\. 2020-03-09 · release notes: Uprising Release Notes · NOT verified by the rules team · follow-up cut off/m,
      said,
    );
    assert.match(out, /^ {5}Q: Does it\?\n {5}A: No\.\n {5}And if it is facedown\?\n {5}Source: https:\/\/example\.org\/uprising\.pdf$/m, said);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
