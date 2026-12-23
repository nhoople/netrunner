// Tests for nrdb_rulings.py, the /sync step that keeps the local copy of
// netrunnerdb.com's rulings page current. Everything here is invented: the
// cards, the rulings and the page are made up for the test, so no site text
// is in the repo and no test reaches the network or the real copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "nrdb_rulings.py");

// One printing heading and its rulings, in the page's markup.
function printing(code, title, entries) {
  const li = entries.map((e) => {
    const src = e.source ? `<h4><a href="https://example.invalid">Team</a> [${e.source}]</h4>\n` : "";
    const qa = e.pairs.map(([q, a]) => `<p>${q}</p>\n\n<blockquote>\n  <p>${a}</p>\n</blockquote>\n`).join("\n");
    const note = e.note ? `<p>${e.note}</p>\n` : "";
    return `<li class="legality-${e.verified ? "verified" : "unverified"}">\n<em>Updated ${e.date}</em>\n${src}${qa}${note}</li>`;
  });
  return `<h4><a id="${code}" href="/en/card/${code}">${title}</a> (<span class="icon icon-core"></span> Made Up, 1)</h4>\n<ul class="rulings-list">\n${li.join("\n")}\n</ul>\n`;
}

const page = (...printings) =>
  `<!DOCTYPE html><html><body><nav><ul><li><a href="#90001">Made Up</a></li></ul></nav>\n${printings.join("\n")}</body></html>`;

const Q1 = "If the Wobble Fish subroutine ends the run, does the Runner still lose a <span class=\"icon icon-click\"></span>?";
const A1 = "Yes. The loss happens first.";
const Q2 = "Can Wobble Fish be rezzed during a run on another server?";
const A2 = "Only at a rez window.";
const Q3 = "Does Paper Lantern count hosted cards?";
const A3 = "No, only installed ones.";

function basePage(over = {}) {
  const fish = [
    { date: "2026-05-01", verified: true, source: "Rules Team Update", pairs: [[Q1, over.a1 ?? A1]], note: "Updated (2026.05)." },
    { date: "2024-01-02", verified: over.v2 ?? false, pairs: [[Q2, A2]] },
  ];
  if (over.extra) fish.push(over.extra);
  const printings = [
    printing("90001", "Wobble Fish", fish),
    // A reprint of the same card: merged by title, its repeated ruling kept once.
    printing("91001", "Wobble Fish", [fish[0]]),
  ];
  if (!over.dropLantern) printings.push(printing("90002", "Paper Lantern", [{ date: "2023-03-03", verified: true, pairs: [[Q3, A3]] }]));
  return page(...printings);
}

// A made-up engine: two cards, the cards pin's ruling on one, and the test on it.
function engine(root) {
  const v = join(root, "vendor", "cards-data");
  const put = (p, data) => {
    mkdirSync(dirname(join(v, p)), { recursive: true });
    writeFileSync(join(v, p), JSON.stringify(data));
  };
  put("PIN.json", { tag: "v0.0.1" });
  put("rules/pool.json", {});
  put("rules/corp/ice/wobble-fish.json", { id: "wobble-fish", title: "Wobble Fish", abilities: [{ rule: "6.2.5" }] });
  put("rules/runner/resource/paper-lantern.json", { id: "paper-lantern", title: "Paper Lantern", abilities: [] });
  put("rulings/rulings/wobble-fish.json", {
    cardId: "wobble-fish",
    rulings: [{ dateUpdate: "2019-01-01", rulesTeamVerified: false, source: "faq", question: Q1, answer: A1 }],
  });
  mkdirSync(join(root, "tests", "generated"), { recursive: true });
  writeFileSync(
    join(root, "tests", "generated", "rulings-coverage.json"),
    JSON.stringify({ rulings: { "wobble-fish#1": ["wobble.test.ts › Wobble Fish: the click goes first (ruling 1)"] } }),
  );
  return root;
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "nrdb-rulings-"));
  const copy = join(dir, "copy");
  const eng = engine(join(dir, "engine"));
  const catalog = join(dir, "catalog");
  const flags = join(dir, "flags.json");
  mkdirSync(join(catalog, "v2"), { recursive: true });
  writeFileSync(join(catalog, "v2", "card_sets.json"), JSON.stringify([{ id: "made_up", date_release: "2020-01-01" }]));
  const html = (name, text) => {
    const f = join(dir, name);
    writeFileSync(f, text);
    return f;
  };
  const run = (...args) => {
    const r = spawnSync("python3", ["-I", SCRIPT, "--copy", copy, "--engine", eng, "--catalog", catalog, "--flags", flags, ...args], {
      encoding: "utf8",
    });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  return { dir, copy, catalog, flags, html, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

const state = (copy) => JSON.parse(readFileSync(join(copy, "rulings-page.json"), "utf8"));

function writeState(copy, daysAgo, releasedSets = ["made_up"]) {
  mkdirSync(copy, { recursive: true });
  const fetched = new Date(Date.now() - daysAgo * 86400000).toISOString().replace(/\.\d+Z$/, "+00:00");
  writeFileSync(join(copy, "rulings-page.json"), JSON.stringify({ source: "x", fetched, releasedSets, titles: {} }));
}

test("nrdb_rulings.py merges printings by title, keeps the source line and folds a note into its answer", () => {
  const t = setup();
  try {
    const r = t.run("--from-html", t.html("p.html", basePage()));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /3 entries on 2 titles, 2 verified/);
    const s = state(t.copy);
    const fish = s.titles["wobble-fish"];
    assert.deepEqual(fish.printings, ["90001", "91001"]);
    assert.equal(fish.rulings.length, 2);
    assert.equal(fish.rulings[0].source, "Team [Rules Team Update]");
    assert.equal(fish.rulings[0].pairs.length, 1, "the note after the answer is not a new question");
    assert.match(fish.rulings[0].pairs[0].q, /lose a \[click\]\?$/);
    assert.match(fish.rulings[0].pairs[0].a, /^Yes\. The loss happens first\. Updated/);
    assert.equal(s.titles["paper-lantern"].cardId, "paper-lantern");
    assert.ok(!existsSync(join(t.copy, "rulings-page.html")), "a saved page given with --from-html is not stored as fetched");
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py reports a changed answer, a new ruling, a new verified mark and a ruling gone, with the tests on them", () => {
  const t = setup();
  try {
    assert.equal(t.run("--from-html", t.html("a.html", basePage())).code, 0);
    const changed = basePage({
      a1: "No. The run ends before the loss.",
      v2: true,
      dropLantern: true,
      extra: { date: "2026-11-11", verified: true, pairs: [["Does Wobble Fish trash itself after use?", "No."]] },
    });
    const r = t.run("--from-html", t.html("b.html", changed));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Since the last copy: 1 new, 1 changed, 1 newly verified, 0 verified mark removed, 1 gone\./);
    assert.match(r.out, /- changed answer · Wobble Fish \(wobble-fish\) · 2026-05-01 · verified/);
    assert.match(r.out, /cards pin: wobble-fish#1 · tests on it: 1 · card's abilities model: CR 6\.2\.5/);
    assert.match(r.out, /wobble\.test\.ts › Wobble Fish: the click goes first \(ruling 1\)/);
    assert.match(r.out, /- new ruling · Wobble Fish \(wobble-fish\) · 2026-11-11/);
    assert.match(r.out, /- newly verified · Wobble Fish/);
    assert.match(r.out, /- gone from the site · Paper Lantern \(paper-lantern\)/);
    assert.match(r.out, /one "rulings update" findings row/);
    assert.ok(existsSync(join(t.copy, "rulings-page.prev.json")), "the copy before the fetch is kept");
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py reports nothing changed when the page is the same", () => {
  const t = setup();
  try {
    t.run("--from-html", t.html("a.html", basePage()));
    const r = t.run("--from-html", t.html("a.html", basePage()), "--dry-run");
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /0 new, 0 changed, 0 newly verified, 0 verified mark removed, 0 gone/);
    assert.match(r.out, /--dry-run: the copy and the flag list are unchanged/);
    assert.ok(!existsSync(join(t.copy, "rulings-page.prev.json")));
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py compares the first fetch with TL-rulings-2's card-page copy", () => {
  const t = setup();
  try {
    mkdirSync(t.copy, { recursive: true });
    const md = (q, a) => `${q}\n\n> ${a}`;
    writeFileSync(
      join(t.copy, "nrdb-rulings.json"),
      JSON.stringify({
        "wobble-fish": {
          pageEntries: [
            { id: 1, verified: true, text: `####[Team](https://example.invalid) [Rules Team Update]\n${md(Q1, A1)}\n\nUpdated (2026.05).` },
            { id: 2, verified: false, text: md(Q2, A2) },
          ],
        },
      }),
    );
    writeFileSync(join(t.copy, "nrdb-rest.json"), JSON.stringify({ "paper-lantern": { pageEntries: [{ id: 3, verified: true, text: md(Q3, "<strong>Yes</strong>, all of them.") }] } }));
    const r = t.run("--from-html", t.html("a.html", basePage()), "--dry-run");
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /compared with TL-rulings-2's card pages/);
    assert.match(r.out, /0 new, 1 changed, 0 newly verified/);
    assert.match(r.out, /- changed answer · Paper Lantern/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py counts what the cards pin lacks and lists it with --against-pin", () => {
  const t = setup();
  try {
    const r = t.run("--from-html", t.html("a.html", basePage()), "--dry-run", "--against-pin");
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Against the cards pin \(v0\.0\.1\): 2 question-and-answer pairs not in it \(2 titles\), 0 answers differ, 0 answers the pin cuts, 1 marked verified only on the site\./);
    assert.match(r.out, /verified only on the site \(1\):\n\s+Wobble Fish \(wobble-fish#1\) · 2026-05-01/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py --if-due skips a fresh copy without fetching, and runs once it is over 7 days old", () => {
  const t = setup();
  try {
    writeState(t.copy, 2);
    const fresh = t.run("--if-due");
    assert.equal(fresh.code, 0, fresh.err);
    assert.match(fresh.out, /is fresh \(fetched \d{4}-\d\d-\d\d \(2 days ago\)\): not fetching\./);
    writeState(t.copy, 8);
    const old = t.run("--if-due", "--from-html", t.html("a.html", basePage()), "--dry-run");
    assert.equal(old.code, 0, old.err);
    assert.match(old.out, /3 entries on 2 titles/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py --status names a card set released since the last fetch", () => {
  const t = setup();
  try {
    writeState(t.copy, 1);
    assert.match(t.run("--status").out, /fetched .* \(1 day ago\); fresh/);
    writeFileSync(
      join(t.catalog, "v2", "card_sets.json"),
      JSON.stringify([
        { id: "made_up", date_release: "2020-01-01" },
        { id: "next_up", date_release: "2021-01-01" },
        { id: "not_yet", date_release: "2999-01-01" },
      ]),
    );
    assert.match(t.run("--status").out, /card set released since: next_up; is due: \/sync step 4 refreshes it/);
    rmSync(t.copy, { recursive: true });
    assert.match(t.run("--status").out, /none on this computer/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py keeps the copy when the page holds far fewer rulings than it", () => {
  const t = setup();
  try {
    t.run("--from-html", t.html("a.html", basePage()));
    const thin = page(printing("90002", "Paper Lantern", [{ date: "2023-03-03", verified: true, pairs: [[Q3, A3]] }]));
    const r = t.run("--from-html", t.html("thin.html", thin));
    assert.notEqual(r.code, 0);
    assert.match(r.err, /the page holds 1 rulings, against 3 .* Not writing the copy/);
    assert.equal(state(t.copy).titles["wobble-fish"].rulings.length, 2);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py refuses to write the copy inside a git repository", () => {
  const t = setup();
  try {
    const repo = join(t.dir, "repo");
    mkdirSync(repo);
    spawnSync("git", ["init", "-q", repo]);
    const r = spawnSync("python3", ["-I", SCRIPT, "--copy", join(repo, "copy"), "--engine", join(t.dir, "engine"), "--from-html", t.html("a.html", basePage())], {
      encoding: "utf8",
    });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /inside a git repository/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py starts a new pair at a follow-up question that ends in a quote, not only at a bare '?'", () => {
  const code = [
    "import sys, json",
    `sys.path.insert(0, ${JSON.stringify(dirname(SCRIPT))})`,
    "import nrdb_rulings as N",
    "print(json.dumps(N.pairs(sys.argv[1])[1]))",
  ].join("\n");
  const text = 'Can Wobble Fish fire twice?\n> No.\nUpdated (2026.06).\n"Does it then trash itself?"\n> Yes.';
  const r = spawnSync("python3", ["-I", "-c", code, text], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [
    ["Can Wobble Fish fire twice?", "No. Updated (2026.06)."],
    ['"Does it then trash itself?"', "Yes."],
  ]);
});

// Every invented question and answer: none may reach the flag list, the issue or the log.
const TEXTS = [Q1, A1, Q2, A2, Q3, A3].map((x) => x.replace(/<[^>]+>/g, "").slice(0, 25));
const noText = (s, what) => {
  for (const x of TEXTS) assert.ok(!s.includes(x), `${what} holds ruling text: ${x}`);
};

test("nrdb_rulings.py writes the flag list with ids, numbers and kinds only, and says when it changed", () => {
  const t = setup();
  try {
    const r = t.run("--from-html", t.html("a.html", basePage()));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Flag list changed: 2 cards flagged against cards v0\.0\.1 \(new file\)\. Ship flags\.json through a meta PR/);
    const text = readFileSync(t.flags, "utf8");
    noText(text, "the flag list");
    const f = JSON.parse(text);
    assert.equal(f.cardsTag, "v0.0.1");
    assert.deepEqual(f.cards, { "paper-lantern": { new: 1 }, "wobble-fish": { rulings: { 1: ["verified"] }, new: 1 } });
    assert.match(t.run("--from-html", t.html("a.html", basePage())).out, /Flag list unchanged: 2 cards flagged/);
    const r2 = t.run("--from-html", t.html("b.html", basePage({ a1: "No. The run ends before the loss." })));
    assert.match(r2.out, /Flag list changed: 2 cards flagged against cards v0\.0\.1 \(was 2 cards against cards v0\.0\.1\)/);
    assert.deepEqual(JSON.parse(readFileSync(t.flags, "utf8")).cards["wobble-fish"].rulings, { 1: ["changed", "verified"] });
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py flags a pin ruling the site no longer has as gone", () => {
  const t = setup();
  try {
    const noFish1 = page(
      printing("90001", "Wobble Fish", [{ date: "2024-01-02", verified: false, pairs: [[Q2, A2]] }]),
      printing("90002", "Paper Lantern", [{ date: "2023-03-03", verified: true, pairs: [[Q3, A3]] }]),
    );
    const r = t.run("--from-html", t.html("a.html", noFish1));
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(JSON.parse(readFileSync(t.flags, "utf8")).cards["wobble-fish"], { rulings: { 1: ["gone"] }, new: 1 });
  } finally {
    t.done();
  }
});

// Cards' import keeps a replaced ruling in its place with `supersededBy`, and
// adds the site's ruling after it.
test("nrdb_rulings.py skips a superseded pin ruling and matches the site with the one that replaced it", () => {
  const t = setup();
  try {
    writeFileSync(
      join(t.dir, "engine", "vendor", "cards-data", "rulings", "rulings", "wobble-fish.json"),
      JSON.stringify({
        cardId: "wobble-fish",
        rulings: [
          { rulesTeamVerified: false, question: Q1, answer: "No. The run ends before the loss.", supersededBy: 3 },
          // Still in force, but it ends in a cut-off question that ruling 3 answers.
          { rulesTeamVerified: false, question: Q2, answer: `${A2}\n\n${Q1}`, followUpCut: true },
          { rulesTeamVerified: true, question: Q1, answer: A1 },
        ],
      }),
    );
    const r = t.run("--from-html", t.html("a.html", basePage()), "--against-pin");
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /0 answers differ, 0 answers the pin cuts, 0 marked verified only on the site/);
    assert.equal(state(t.copy).titles["wobble-fish"].rulings[0].pairs[0].pinMatch.pin, "wobble-fish#3");
    assert.deepEqual(JSON.parse(readFileSync(t.flags, "utf8")).cards, { "paper-lantern": { new: 1 } });
  } finally {
    t.done();
  }
});

// High-Stakes Job's one ruling: its only answer line is a statement the site
// ends in a question mark.
test("nrdb_rulings.py reads an only answer line that ends in '?' as the answer, in the pin and on the site", () => {
  const code = [
    "import sys, json",
    `sys.path.insert(0, ${JSON.stringify(dirname(SCRIPT))})`,
    "import nrdb_rulings as N",
    "q, a = sys.argv[1:]",
    "print(json.dumps([N.ours_pairs({'question': q, 'answer': a}), N.pairs(f'{q}\\n> {a}')[1]]))",
  ].join("\n");
  const pair = ["When does Wobble Fish trigger?", "Wobble Fish triggers at once, much like Paper Lantern?"];
  const r = spawnSync("python3", ["-I", "-c", code, ...pair], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [[pair], [pair]]);
});

test("nrdb_rulings.py stops without writing when the verified marks or answers thin out, or unanswered questions grow", () => {
  const t = setup();
  try {
    assert.equal(t.run("--from-html", t.html("a.html", basePage())).code, 0);
    const before = readFileSync(join(t.copy, "rulings-page.json"), "utf8");
    const stripped = basePage().replaceAll("legality-verified", "legality-unverified");
    const r1 = t.run("--from-html", t.html("s.html", stripped));
    assert.notEqual(r1.code, 0);
    assert.match(r1.err, /the page holds 0 verified marks, against 2 in the copy of .* Not writing the copy/);
    const noAnswers = basePage().replace(/<blockquote>[\s\S]*?<\/blockquote>/g, "");
    const r2 = t.run("--from-html", t.html("n.html", noAnswers));
    assert.notEqual(r2.code, 0);
    assert.match(r2.err, /the page holds 0 answers, against 3/);
    const oneMore = basePage({ extra: { date: "2026-11-11", verified: true, pairs: [["Does Wobble Fish trash itself after use?", ""]] } }).replace(
      /<p>Does Wobble Fish trash itself after use\?<\/p>\n\n<blockquote>\n  <p><\/p>\n<\/blockquote>/,
      "<p>Does Wobble Fish trash itself after use?</p>",
    );
    const r3 = t.run("--from-html", t.html("u.html", oneMore));
    assert.notEqual(r3.code, 0);
    assert.match(r3.err, /1 questions with no answer, against 0/);
    assert.equal(readFileSync(join(t.copy, "rulings-page.json"), "utf8"), before, "the copy is unchanged");
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py --if-due matches a fresh copy against a new cards pin without fetching", () => {
  const t = setup();
  try {
    assert.equal(t.run("--from-html", t.html("a.html", basePage())).code, 0);
    const pin = join(t.dir, "engine", "vendor", "cards-data", "PIN.json");
    writeFileSync(pin, JSON.stringify({ tag: "v0.0.2" }));
    // The import step brought the site's answer and mark into the pin.
    writeFileSync(
      join(t.dir, "engine", "vendor", "cards-data", "rulings", "rulings", "wobble-fish.json"),
      JSON.stringify({ cardId: "wobble-fish", rulings: [{ rulesTeamVerified: true, question: Q1, answer: A1 }, { rulesTeamVerified: false, question: Q2, answer: A2 }] }),
    );
    const r = t.run("--if-due");
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /matched again against cards v0\.0\.2 \(it was matched against v0\.0\.1\), without fetching/);
    assert.match(r.out, /Flag list changed: 1 card flagged against cards v0\.0\.2/);
    const f = JSON.parse(readFileSync(t.flags, "utf8"));
    assert.equal(f.cards["wobble-fish"], undefined, "the card's warning goes once its pin rulings match the site");
    assert.equal(state(t.copy).cardsTag, "v0.0.2");
    assert.match(t.run("--if-due").out, /is fresh .*: not fetching/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py --repin refuses without the engine's vendor data and leaves the copy as it is", () => {
  const t = setup();
  try {
    assert.equal(t.run("--from-html", t.html("a.html", basePage())).code, 0);
    const before = readFileSync(join(t.copy, "rulings-page.json"), "utf8");
    rmSync(join(t.dir, "engine", "vendor", "cards-data", "PIN.json"));
    const r = t.run("--repin");
    assert.notEqual(r.code, 0);
    assert.match(r.err, /--repin needs the engine's vendor\/ cards data/);
    assert.equal(readFileSync(join(t.copy, "rulings-page.json"), "utf8"), before);
  } finally {
    t.done();
  }
});

function weekly(t, name, html, last) {
  const out = join(t.dir, name);
  const args = ["-I", SCRIPT, "--weekly", "--cards", join(t.dir, "engine", "vendor", "cards-data"), "--cards-tag", "v0.0.1",
    "--out", out, "--run-url", "https://example.invalid/run/1", "--from-html", t.html(`${name}.html`, html)];
  if (last) args.push("--issue-body", last);
  const r = spawnSync("python3", args, { encoding: "utf8" });
  const read = (f) => (existsSync(join(out, f)) ? readFileSync(join(out, f), "utf8") : "");
  return { code: r.status, out: r.stdout, err: r.stderr, body: read("body.md"), comment: read("comment.md"), bodyFile: join(out, "body.md") };
}

test("nrdb_rulings.py --weekly writes the issue with counts and ids only, and tells a changed answer by its hash", () => {
  const t = setup();
  try {
    const w1 = weekly(t, "w1", basePage());
    assert.equal(w1.code, 0, w1.err);
    for (const [what, s] of [["body", w1.body], ["comment", w1.comment], ["log", w1.out + w1.err]]) noText(s, what);
    assert.match(w1.body, /<!-- nrdb-rulings-state v1 [A-Za-z0-9+/=]+ -->/);
    assert.match(w1.body, /The site: 3 rulings on 2 cards, 2 verified, 3 questions\./);
    assert.match(w1.body, /0 with a changed answer, 0 with an answer cut, 1 verified only on the site, 0 gone/);
    assert.match(w1.body, /\| wobble-fish \| #1 verified only on the site \| 1 \|/);
    assert.match(w1.body, /First run: nothing to compare with yet/);
    assert.ok(!existsSync(t.copy), "the weekly run never touches the copy");

    const w2 = weekly(t, "w2", basePage({ a1: "No. The run ends before the loss.", v2: true }), w1.bodyFile);
    assert.equal(w2.code, 0, w2.err);
    for (const [what, s] of [["body", w2.body], ["comment", w2.comment], ["log", w2.out + w2.err]]) noText(s, what);
    assert.match(w2.body, /0 new, 1 changed answer, 1 newly verified, 0 verified mark removed, 0 gone\./);
    assert.match(w2.body, /- wobble-fish: changed answer \(pin wobble-fish#1\)/);
    assert.match(w2.body, /\| wobble-fish \| #1 changed answer, verified only on the site \| 1 \|/);
    assert.match(w2.comment, /Since last week: 0 new, 1 changed answer, 1 newly verified/);
    assert.match(w2.out, /wobble-fish: changed answer \(pin wobble-fish#1\)/);
  } finally {
    t.done();
  }
});

test("nrdb_rulings.py --weekly stops on a page with its verified marks stripped, keeps last week's comparison, and says so", () => {
  const t = setup();
  try {
    const w1 = weekly(t, "w1", basePage());
    assert.equal(w1.code, 0, w1.err);
    const w2 = weekly(t, "w2", basePage().replaceAll("legality-verified", "legality-unverified"), w1.bodyFile);
    assert.equal(w2.code, 1);
    assert.match(w2.err, /Stopped: the page holds 0 verified marks, against 2 in last week's run/);
    assert.match(w2.body, /\*\*stopped\.\*\* the page holds 0 verified marks/);
    assert.equal(w2.body.match(/<!-- nrdb-rulings-state v1 .* -->/)[0], w1.body.match(/<!-- nrdb-rulings-state v1 .* -->/)[0]);
    assert.match(w2.body, /\| wobble-fish \| #1 verified only on the site \| 1 \|/, "last week's table stays");
    assert.match(w2.comment, /^Stopped on \d{4}-\d\d-\d\d/);
  } finally {
    t.done();
  }
});
