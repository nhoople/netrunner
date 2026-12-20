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
  return lookupWith({}, engineDir, ...args);
}

function lookupWith(env, engineDir, ...args) {
  const r = spawnSync(process.execPath, [join(here, "lookup.mjs"), ...args, "--engine", engineDir], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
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
function madeUpEngine(root) {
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
}

test("each ruling prints its number, source, verified mark and a cut follow-up", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-rulings-"));
  try {
    madeUpEngine(root);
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

// The local copy of netrunnerdb.com's rulings that /sync keeps (nrdb_rulings.py
// writes it; never in a repo or CI). Invented here, as the script would write it.
test("--rulings adds the netrunnerdb.com copy's rulings, with its date and how each stands against the cards pin", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-site-rulings-"));
  try {
    madeUpEngine(root);
    const copy = join(root, "copy");
    mkdirSync(copy);
    writeFileSync(
      join(copy, "rulings-page.json"),
      JSON.stringify({
        source: "https://netrunnerdb.com/en/rulings",
        fetched: "2026-12-01T10:00:00+00:00",
        cardsTag: "v0.0.0",
        titles: {
          simulchip: {
            title: "Simulchip",
            cardId: "simulchip",
            printings: ["90001"],
            rulings: [
              {
                date: "2026-11-02",
                verified: true,
                source: "Team [Rules Team Update]",
                pairs: [
                  { q: "Does it?", a: "Yes, now it does.", pinMatch: { pin: "simulchip#2", kind: "answer differs", verifiedOnlyOnSite: true } },
                  { q: "Can it host itself?", a: "No.", pinMatch: { pin: null, kind: "not in the pin", verifiedOnlyOnSite: true } },
                ],
              },
            ],
          },
        },
      }),
    );
    const { out, said } = lookupWith({ LOOKUP_RULINGS_COPY: copy }, root, "card", "simulchip", "--rulings");
    assert.match(out, /^Rulings \(2\):/m, said);
    assert.match(out, /^netrunnerdb\.com rulings \(local copy of https:\/\/netrunnerdb\.com\/en\/rulings, fetched 2026-12-01\) \(1\):$/m, said);
    assert.match(out, /^ {2}1\. 2026-11-02 · Team \[Rules Team Update\] · verified on netrunnerdb\.com$/m, said);
    assert.match(out, /^ {5}Q: Does it\?\n {5}A: Yes, now it does\.\n {5}-> cards pin ruling 2 \(answer differs\); the pin does not mark it verified$/m, said);
    assert.match(out, /^ {5}-> not in the cards pin$/m, said);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--rulings without a local copy prints the cards pin's rulings and says there is no copy", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-no-copy-"));
  try {
    madeUpEngine(root);
    const { out, said } = lookupWith({ LOOKUP_RULINGS_COPY: join(root, "no-copy") }, root, "card", "simulchip", "--rulings");
    assert.match(out, /^Rulings \(2\):/m, said);
    assert.match(out, /^netrunnerdb\.com rulings: no local copy on this computer, so the cards pin only/m, said);
    assert.doesNotMatch(out, /fetched/, said);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
