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
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  return { out: r.stdout, err: r.stderr, said };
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
  assert.match(out, /^Cards pin rulings \(cards v\S+[^)]*\) \([1-9]\d*\):/m, said);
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
test("--rulings prints the netrunnerdb.com copy's rulings first, then the pin's, each marked where the site changed it", () => {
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
    assert.match(out, /^netrunnerdb\.com rulings, the current ones \(local copy of https:\/\/netrunnerdb\.com\/en\/rulings, fetched 2026-12-01\) \(1\):$/m, said);
    assert.ok(out.indexOf("netrunnerdb.com rulings, the current ones") < out.indexOf("Cards pin rulings"), `the site's rulings come first\n${said}`);
    assert.match(out, /^Cards pin rulings \(cards v0\.0\.0; cards' last rulings import, read beside the site's above\) \(2\):$/m, said);
    assert.match(out, /^ {2}1\. 2024-01-01 .*\n {5}! no netrunnerdb\.com ruling matches it \(replaced, removed, or worded too differently to match\)/m, said);
    assert.match(out, /^ {2}2\. 2020-03-09 .*\n {5}! changed on netrunnerdb\.com: changed answer, verified only on the site; site ruling 1 above is current$/m, said);
    assert.match(out, /^ {2}1\. 2026-11-02 · Team \[Rules Team Update\] · verified on netrunnerdb\.com$/m, said);
    assert.match(out, /^ {5}Q: Does it\?\n {5}A: Yes, now it does\.\n {5}-> cards pin ruling 2 \(answer differs\); the pin does not mark it verified$/m, said);
    assert.match(out, /^ {5}-> not in the cards pin$/m, said);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The flag list nrdb_rulings.py writes from the copy into this repo (ids,
// numbers and kinds only): what lookup says without the copy, here and in CI.
function withFlags(root, cards) {
  const f = join(root, "flags.json");
  writeFileSync(f, JSON.stringify({ cardsTag: "v0.0.0", asOf: "2026-12-01", cards }));
  return f;
}

test("--rulings without a local copy says the pin's rulings may be stale and names the card's flagged ones, on stderr and above them", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-no-copy-"));
  try {
    madeUpEngine(root);
    const env = { LOOKUP_RULINGS_COPY: join(root, "no-copy"), LOOKUP_RULINGS_FLAGS: withFlags(root, { simulchip: { rulings: { 2: ["changed", "verified"] }, new: 1 } }) };
    const { out, err, said } = lookupWith(env, root, "card", "simulchip", "--rulings");
    const named = /netrunnerdb\.com differs for Simulchip \(flag list of 2026-12-01, cards v0\.0\.0\): ruling 2 \(changed answer, verified only on the site\); 1 question on the site the pin lacks/;
    assert.match(err, /no local copy of netrunnerdb\.com's rulings .* copy from cards' last rulings import and may be stale/, said);
    assert.match(err, named, said);
    assert.match(out, /^Rulings: no local copy of netrunnerdb\.com's rulings on this computer/m, said);
    assert.match(out, named, said);
    assert.ok(out.search(named) < out.indexOf("Cards pin rulings"), `the notice comes above the rulings\n${said}`);
    assert.match(out, /^ {2}2\. 2020-03-09 .*\n {5}! flagged: changed answer, verified only on the site$/m, said);
    assert.doesNotMatch(out, /fetched/, said);

    const quiet = lookupWith({ ...env, LOOKUP_RULINGS_FLAGS: withFlags(root, {}) }, root, "card", "simulchip", "--rulings");
    assert.match(quiet.err, /may be stale\. netrunnerdb\.com matched all of Simulchip's pin rulings/, quiet.said);
    const none = lookupWith({ ...env, LOOKUP_RULINGS_FLAGS: join(root, "missing.json") }, root, "card", "simulchip", "--rulings");
    assert.match(none.err, /may be stale\. The flag list \(pin-rulings-flags\.json\) is missing/, none.said);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The real flag list against the real pin: the first card the list flags a
// ruling of, so a rewritten list needs no edit here.
test("--rulings without a local copy names a flagged pin ruling from the committed flag list", (t) => {
  const { cards } = JSON.parse(readFileSync(join(here, "pin-rulings-flags.json"), "utf8"));
  const flagged = Object.entries(cards).find(([, c]) => c.rulings);
  if (!flagged) return t.skip("the list flags no ruling");
  const n = Object.keys(flagged[1].rulings)[0];
  const { out, err, said } = lookupWith({ LOOKUP_RULINGS_COPY: join(tmpdir(), "lookup-no-such-copy") }, engine, "card", flagged[0], "--rulings");
  assert.match(err, new RegExp(`netrunnerdb\\.com differs for .+ \\(flag list of \\d{4}-\\d\\d-\\d\\d, cards v[^)]+\\):.* ruling ${n} \\(`), said);
  assert.match(out, new RegExp(`^ {2}${n}\\. .*\\n {5}! flagged: `, "m"), said);
});

// Cards keeps a ruling the site replaced in its place, marked `supersededBy`,
// so the numbers the engine cites never move.
test("--rulings names the ruling that replaced a superseded one, with and without the local copy", () => {
  const root = mkdtempSync(join(tmpdir(), "lookup-superseded-"));
  try {
    madeUpEngine(root);
    const file = join(root, "vendor", "cards-data", "rulings", "rulings", "simulchip.json");
    const data = JSON.parse(readFileSync(file, "utf8"));
    data.rulings[0].supersededBy = 3;
    data.rulings.push({ dateUpdate: "2026-01-01", rulesTeamVerified: true, source: "rules_team", sourceIds: ["nsg_rules_team"], text: "It still does." });
    writeFileSync(file, JSON.stringify(data));
    const label = /^ {2}1\. 2024-01-01 .*\n {5}! superseded by ruling 3 below: do not rely on this one\n {5}It does\.$/m;
    const bare = lookupWith({ LOOKUP_RULINGS_COPY: join(root, "no-copy"), LOOKUP_RULINGS_FLAGS: withFlags(root, {}) }, root, "card", "simulchip", "--rulings");
    assert.match(bare.out, label, bare.said);
    assert.equal(bare.out.match(/superseded by/g).length, 1, bare.said);
    const copy = join(root, "copy");
    mkdirSync(copy);
    writeFileSync(join(copy, "rulings-page.json"), JSON.stringify({ fetched: "2026-12-01", cardsTag: "v0.0.0", titles: {} }));
    const beside = lookupWith({ LOOKUP_RULINGS_COPY: copy }, root, "card", "simulchip", "--rulings");
    assert.match(beside.out, label, beside.said);
    assert.equal(beside.out.match(/no netrunnerdb\.com ruling matches it/g).length, 2, `only the rulings still in force are matched\n${beside.said}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
