#!/usr/bin/env node
// Look up Comprehensive Rules nodes and cards at the versions the engine pins.
// Reads netrunner-engine/vendor/{cr-data,cards-data}; no dependencies.
//
//   lookup.mjs cr <number|id> [--depth N] [--examples]
//   lookup.mjs cr --search <text> [--limit N]
//   lookup.mjs card <title|id> [--ir] [--rulings]
//   lookup.mjs card --search <text> [--limit N]
//   lookup.mjs kind <effect_kind> [--limit N]
//
// --engine <dir> reads another engine checkout's vendor/ (a worktree, say).
// card --rulings prints netrunnerdb.com's rulings first, from the local copy
// /sync keeps beside the workspace, as the current ones, then the cards pin's,
// each marked where the site differs. Without the copy it says the pin's may be
// behind the site and names the card's pin rulings the site changed, from
// pin-rulings-flags.json beside this file. A pin ruling the site has replaced
// (`supersededBy`) is labeled with the ruling that replaced it.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const META = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (["search", "limit", "depth", "engine"].includes(key)) {
        out.flags[key] = next;
        i++;
      } else out.flags[key] = true;
    } else out._.push(a);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const engine = resolve(args.flags.engine ?? process.env.LOOKUP_ENGINE ?? join(META, "netrunner-engine"));
const vendor = join(engine, "vendor");
const limit = Number(args.flags.limit ?? 20);

function die(msg) {
  console.error(msg);
  process.exit(1);
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const norm = (s) =>
  String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Warn when vendor/ is older than the engine's pin file.
function checkPin(kind) {
  const dir = join(vendor, kind === "cr" ? "cr-data" : "cards-data");
  const pinFile = join(engine, "data", kind === "cr" ? "cr-pin.json" : "cards-pin.json");
  const fetch = kind === "cr" ? "npm run fetch-cr" : "npm run fetch-cards";
  if (!existsSync(join(dir, "PIN.json"))) die(`No ${dir}. Run \`${fetch}\` in ${engine}.`);
  const have = readJson(join(dir, "PIN.json")).tag;
  const want = existsSync(pinFile) ? readJson(pinFile).tag : have;
  if (have !== want) console.error(`warning: vendor has ${kind} ${have} but the engine pins ${want}. Run \`${fetch}\`.`);
  return { dir, tag: have };
}

// ---------- Comprehensive Rules ----------

function loadCr() {
  const { dir, tag } = checkPin("cr");
  const nodes = readJson(join(dir, "nodes.json"));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byNumber = new Map(nodes.filter((n) => n.number).map((n) => [n.number, n]));
  return { nodes, byId, byNumber, tag };
}

function nodeLine(n) {
  const head = [n.number, n.title].filter(Boolean).join(" ");
  const text = n.text_plain ?? n.snippet_plain ?? "";
  return text && text !== n.title ?`${head}${n.title ? "." : ""} ${text}`.trim() : head;
}

function printNode(cr, n, depth, indent, withExamples) {
  console.log(`${"  ".repeat(indent)}${nodeLine(n)}`);
  if (withExamples) {
    for (const e of n.examples ?? []) console.log(`${"  ".repeat(indent + 1)}Example: ${e.text_plain}`);
  }
  if (depth <= 0) {
    const kids = (n.child_ids ?? []).filter((id) => cr.byId.get(id)?.kind !== "example");
    if (kids.length) console.log(`${"  ".repeat(indent + 1)}(${kids.length} child nodes; raise --depth to show)`);
    return;
  }
  for (const id of n.child_ids ?? []) {
    const c = cr.byId.get(id);
    if (c && c.kind !== "example") printNode(cr, c, depth - 1, indent + 1, withExamples);
  }
}

function cmdCr() {
  const cr = loadCr();
  if (args.flags.search) {
    const q = norm(args.flags.search);
    const hits = cr.nodes.filter((n) => n.kind !== "example" && norm(`${n.title ?? ""} ${n.text_plain ?? ""}`).includes(q));
    console.log(`CR ${cr.tag}: ${hits.length} match${hits.length === 1 ? "" : "es"} for "${args.flags.search}"`);
    for (const n of hits.slice(0, limit)) console.log(`  ${nodeLine(n).slice(0, 200)}`);
    if (hits.length > limit) console.log(`  ... ${hits.length - limit} more (--limit N)`);
    return;
  }
  const key = args._[1];
  if (!key) die("usage: lookup.mjs cr <number|id> | cr --search <text>");
  const n = cr.byNumber.get(key) ?? cr.byId.get(key);
  if (!n) die(`No CR node "${key}" in ${cr.tag}. Try: cr --search <text>`);
  const parent = n.parent_id && cr.byId.get(n.parent_id);
  console.log(`CR ${cr.tag} · ${n.kind} ${n.number ?? n.id}${parent ? ` · under ${[parent.number, parent.title].filter(Boolean).join(" ")}` : ""}`);
  if (n.url) console.log(n.url);
  printNode(cr, n, Number(args.flags.depth ?? 0), 0, Boolean(args.flags.examples));
}

// ---------- Cards ----------

// Cards v1.148.0 and later group data/ into rules/, print/, formats/ and
// rulings/; earlier tags keep the flat layout. vendor/cards-data mirrors data/.
function cardPaths(dir, tag) {
  if (existsSync(join(dir, "rules", "pool.json"))) {
    return { rules: join(dir, "rules"), printed: join(dir, "print", "printed"), rulings: join(dir, "rulings", "rulings") };
  }
  if (existsSync(join(dir, "pool.json"))) {
    return { rules: dir, printed: join(dir, "printed"), rulings: join(dir, "rulings") };
  }
  die(`No pool.json in ${dir} (cards ${tag}): neither rules/pool.json nor the flat layout. Run \`npm run fetch-cards\` in ${engine}.`);
}

function loadCards() {
  const { dir, tag } = checkPin("cards");
  const paths = cardPaths(dir, tag);
  for (const p of [paths.printed, paths.rulings]) if (!existsSync(p)) die(`No ${p} (cards ${tag}). Run \`npm run fetch-cards\` in ${engine}.`);
  const cards = [];
  for (const side of ["corp", "runner"]) {
    for (const type of readdirSync(join(paths.rules, side))) {
      const tdir = join(paths.rules, side, type);
      for (const f of readdirSync(tdir)) if (f.endsWith(".json")) cards.push(readJson(join(tdir, f)));
    }
  }
  // Every card has a printed file, so a missing one is an error.
  const printed = (id) => {
    const p = join(paths.printed, `${id}.json`);
    if (!existsSync(p)) die(`No printed text for "${id}" at ${p} (cards ${tag}).`);
    return readJson(p);
  };
  // Only cards with rulings have a file; the folder itself is checked above.
  const rulings = (id) => {
    const p = join(paths.rulings, `${id}.json`);
    return existsSync(p) ? readJson(p).rulings ?? [] : [];
  };
  // ruling-sources.json sits beside the rulings folder (cards v1.148.0 on).
  const sourcesPath = join(dirname(paths.rulings), "ruling-sources.json");
  const sources = new Map(existsSync(sourcesPath) ? readJson(sourcesPath).map((s) => [s.id, s]) : []);
  return { cards, printed, rulings, sources, tag };
}

function findCard(db, key) {
  const q = norm(key);
  const exact = db.cards.filter((c) => c.id === key || norm(c.title) === q || norm(c.id) === q);
  if (exact.length) return { card: exact[0], others: [] };
  const partial = db.cards.filter((c) => norm(c.title).includes(q));
  return partial.length === 1 ? { card: partial[0], others: [] } : { card: null, others: partial };
}

const STAT_KEYS = ["playCost", "installCost", "rezCost", "trashCost", "advancementRequirement", "agendaPoints", "strength", "memoryCost", "link", "influence", "deckLimit", "minimumDeckSize", "influenceLimit"];

function summarizeIr(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((x) => summarizeIr(x, out));
  else if (node && typeof node === "object") {
    if (typeof node.kind === "string") out.add(node.kind);
    if (typeof node.op === "string" && !["do", "seq"].includes(node.op)) out.add(`op:${node.op}`);
    Object.values(node).forEach((v) => summarizeIr(v, out));
  }
  return out;
}

function cmdCard() {
  const db = loadCards();
  if (args.flags.search) {
    const q = norm(args.flags.search);
    const hits = db.cards.filter((c) => norm(`${c.title} ${db.printed(c.id)?.strippedText ?? ""}`).includes(q));
    console.log(`cards ${db.tag}: ${hits.length} match${hits.length === 1 ? "" : "es"} for "${args.flags.search}"`);
    for (const c of hits.slice(0, limit)) console.log(`  ${c.title} (${c.id}) · ${c.side} ${c.type}`);
    if (hits.length > limit) console.log(`  ... ${hits.length - limit} more (--limit N)`);
    return;
  }
  const key = args._.slice(1).join(" ");
  if (!key) die("usage: lookup.mjs card <title|id> | card --search <text>");
  const { card, others } = findCard(db, key);
  if (!card) {
    if (!others.length) die(`No card matching "${key}" in cards ${db.tag}. Try: card --search <text>`);
    console.log(`"${key}" matches ${others.length} cards:`);
    for (const c of others.slice(0, limit)) console.log(`  ${c.title} (${c.id})`);
    process.exit(1);
  }
  const stats = STAT_KEYS.filter((k) => card[k] !== undefined).map((k) => `${k} ${card[k]}`);
  console.log(`${card.title} (${card.id}) · cards ${db.tag}`);
  console.log(`${card.side} ${card.type}${card.subtypes?.length ? ` · ${card.subtypes.join(", ")}` : ""} · ${card.faction ?? "-"}`);
  if (stats.length) console.log(stats.join(" · "));
  if (card.unsupported?.length) console.log(`unsupported: ${JSON.stringify(card.unsupported)}`);
  const p = db.printed(card.id);
  console.log(`\nPrinted text:\n${p?.text ?? "(none)"}`);
  const abilities = card.abilities ?? [];
  console.log(`\nAbilities (${abilities.length}):`);
  for (const a of abilities) {
    const label = [a.class, a.trigger, a.rule && `CR ${a.rule}`, a.id].filter(Boolean).join(" · ");
    console.log(`  - ${label}${a.text ? `: ${a.text}` : ""}`);
    if (!args.flags.ir) console.log(`    uses: ${[...summarizeIr(a.instructions ?? a)].join(", ") || "-"}`);
  }
  const rest = Object.fromEntries(Object.entries(card).filter(([k]) => !["id", "title", "side", "type", "subtypes", "faction", "abilities", "unsupported", "wave", ...STAT_KEYS].includes(k)));
  if (Object.keys(rest).length) console.log(`\nOther fields: ${JSON.stringify(rest)}`);
  if (args.flags.ir) console.log(`\nIR:\n${JSON.stringify(abilities, null, 2)}`);
  const rulings = db.rulings(card.id);
  if (args.flags.rulings) printRulings(card, rulings, db);
  else if (rulings.length) console.log(`\n${rulings.length} ruling(s): add --rulings`);
}

// The local copy of https://netrunnerdb.com/en/rulings that /sync step 4 keeps
// (nrdb_rulings.py) in ../upstream/netrunnerdb-rulings beside the workspace
// folder. It is never in a repo or CI. LOOKUP_RULINGS_COPY names another copy
// folder (the tests), and LOOKUP_RULINGS_FLAGS another flag list.
function rulingsCopy() {
  if (process.env.LOOKUP_RULINGS_COPY) return process.env.LOOKUP_RULINGS_COPY;
  const r = spawnSync("git", ["-C", META, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
  const ws = r.status === 0 ? dirname(r.stdout.trim()) : META;
  return join(ws, "..", "upstream", "netrunnerdb-rulings");
}

const FLAGS = process.env.LOOKUP_RULINGS_FLAGS || join(dirname(fileURLToPath(import.meta.url)), "pin-rulings-flags.json");
const FLAG_WORDS = { changed: "changed answer", cut: "answer cut in the pin", verified: "verified only on the site", gone: "gone (no site ruling matches it)" };
const MAY_BE_STALE = "The cards pin's rulings are a copy from cards' last rulings import and may be stale.";

function printRulings(card, rulings, db) {
  const file = join(rulingsCopy(), "rulings-page.json");
  if (existsSync(file)) withCopy(card, rulings, db, readJson(file));
  else withoutCopy(card, rulings, db);
}

// With the copy: the site's rulings first, as the current ones, then the
// pin's, each marked from how the copy matched the site against it.
function withCopy(card, rulings, db, copy) {
  const rec = copy.titles?.[card.id] ?? Object.values(copy.titles ?? {}).find((t) => norm(t.title) === norm(card.title));
  const site = rec?.rulings ?? [];
  const when = String(copy.fetched ?? "?").slice(0, 10);
  const against = copy.cardsTag && copy.cardsTag !== db.tag ? `; matched against cards ${copy.cardsTag}, not ${db.tag}` : "";
  console.log(`\nnetrunnerdb.com rulings, the current ones (local copy of ${copy.source ?? "netrunnerdb.com"}, fetched ${when}${against}) (${site.length}):`);
  const marks = new Map(); // pin ruling number -> [{site ruling, kinds}]
  site.forEach((r, i) => {
    const head = [r.date ?? "?", r.source || null, r.verified ? "verified on netrunnerdb.com" : "NOT verified on netrunnerdb.com"];
    console.log(`  ${i + 1}. ${head.filter(Boolean).join(" · ")}`);
    for (const p of r.pairs ?? []) {
      console.log(`     ${p.a ? "Q: " : ""}${p.q}`);
      if (p.a) console.log(`     A: ${p.a}`);
      const m = p.pinMatch;
      if (!m) continue;
      const where = m.pin ? `cards pin ruling ${m.pin.split("#")[1]}${m.kind === "same" ? "" : ` (${m.kind})`}` : "not in the cards pin";
      console.log(`     -> ${where}${m.pin && m.verifiedOnlyOnSite ? "; the pin does not mark it verified" : ""}`);
      if (!m.pin) continue;
      const n = m.pin.split("#")[1];
      const kinds = [m.kind === "answer differs" && "changed", m.kind === "answer cut in the pin" && "cut", m.verifiedOnlyOnSite && "verified"].filter(Boolean);
      marks.set(n, [...(marks.get(n) ?? []), { at: i + 1, kinds }]);
    }
    console.log("");
  });
  console.log(`Cards pin rulings (cards ${db.tag}; cards' last rulings import, read beside the site's above) (${rulings.length}):`);
  rulings.forEach((r, i) => {
    const m = marks.get(String(i + 1));
    const at = [...new Set((m ?? []).map((x) => x.at))].join(", ");
    const kinds = [...new Set((m ?? []).flatMap((x) => x.kinds))].sort();
    let mark;
    if (r.supersededBy) mark = null; // its own line already says so
    else if (!m) mark = "! no netrunnerdb.com ruling matches it (replaced, removed, or worded too differently to match): the site's above are current";
    else if (kinds.length) mark = `! changed on netrunnerdb.com: ${kinds.map((k) => FLAG_WORDS[k]).join(", ")}; site ruling ${at} above is current`;
    else mark = `= same as netrunnerdb.com ruling ${at} above`;
    const text = formatRuling(r, i + 1, db.sources).split("\n");
    console.log((mark ? [text[0], `     ${mark}`, ...text.slice(1)] : text).join("\n"));
  });
}

// Without the copy: the pin's rulings, under a notice (also on stderr) that
// they may be stale and which of them netrunnerdb.com has changed, from the
// flag list nrdb_rulings.py writes into this repo.
function withoutCopy(card, rulings, db) {
  const list = existsSync(FLAGS) ? readJson(FLAGS) : null;
  const notice = [`no local copy of netrunnerdb.com's rulings on this computer (/sync step 4 keeps one). ${MAY_BE_STALE}`];
  if (!list) notice.push("The flag list (pin-rulings-flags.json) is missing, so this cannot say which of them the site changed.");
  else {
    const f = list.cards?.[card.id];
    const of = `flag list of ${list.asOf}, cards ${list.cardsTag}${list.cardsTag !== db.tag ? `, not ${db.tag}: ruling numbers may have moved` : ""}`;
    if (!f) notice.push(`netrunnerdb.com matched all of ${card.title}'s pin rulings not marked superseded (${of}).`);
    else {
      const rs = Object.entries(f.rulings ?? {}).map(([n, ks]) => `ruling ${n} (${ks.map((k) => FLAG_WORDS[k] ?? k).join(", ")})`);
      const nw = f.new ? `${f.new} question${f.new === 1 ? "" : "s"} on the site the pin lacks` : null;
      notice.push(`netrunnerdb.com differs for ${card.title} (${of}): ${[...rs, nw].filter(Boolean).join("; ")}. Read the card's rulings on netrunnerdb.com before relying on these.`);
    }
  }
  console.error(`lookup: ${notice.join(" ")}`);
  console.log(`\nRulings: ${notice.join("\n  ")}`);
  console.log(`\nCards pin rulings (cards ${db.tag}) (${rulings.length}):`);
  const flagged = list?.cards?.[card.id]?.rulings ?? {};
  rulings.forEach((r, i) => {
    const text = formatRuling(r, i + 1, db.sources).split("\n");
    const ks = flagged[String(i + 1)];
    console.log((ks ? [text[0], `     ! flagged: ${ks.map((k) => FLAG_WORDS[k] ?? k).join(", ")}`, ...text.slice(1)] : text).join("\n"));
  });
}

// One ruling, numbered as the engine cites it (`card#n`, `(ruling n)`), with
// its date, source, whether the NSG rules team verified it, a cut follow-up,
// and, first, the ruling of the same card that replaced it. Cards before
// TL-rulings-2 carry no source; only the verified mark.
const SOURCE_KIND = { rules_team: "rules team", release_notes: "release notes", faq: "FAQ", mwl: "MWL", unattributed: "no source named" };
function formatRuling(r, n, sources) {
  const clean = (s) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^#+.*\n/, "").trim();
  const named = (r.sourceIds ?? []).map((id) => sources.get(id)?.name ?? id);
  const source = r.source ? `${SOURCE_KIND[r.source] ?? r.source}${named.length ? `: ${named.join(", ")}` : ""}` : null;
  const head = [
    r.dateUpdate ?? "?",
    source,
    r.rulesTeamVerified === true ? "verified by the rules team" : "NOT verified by the rules team",
    r.followUpCut ? "follow-up cut off: its answer is only in the source" : null,
  ].filter(Boolean);
  const indent = (s) => clean(s).replace(/\s*\n\s*/g, "\n     ");
  const lines = [`  ${n}. ${head.join(" · ")}`];
  if (r.supersededBy) lines.push(`     ! superseded by ruling ${r.supersededBy} below: do not rely on this one`);
  if (r.text !== undefined) lines.push(`     ${indent(r.text)}`);
  else lines.push(`     Q: ${indent(r.question)}`, `     A: ${indent(r.answer)}`);
  const urls = (r.sourceIds ?? []).map((id) => sources.get(id)?.url).filter(Boolean);
  if (urls.length) lines.push(`     Source: ${urls.join(" ")}`);
  return `${lines.join("\n")}\n`;
}

function cmdKind() {
  const kind = args._[1];
  if (!kind) die("usage: lookup.mjs kind <effect_kind>");
  const db = loadCards();
  const hits = db.cards.filter((c) => summarizeIr(c.abilities ?? []).has(kind));
  console.log(`cards ${db.tag}: ${hits.length} card${hits.length === 1 ? "" : "s"} use kind "${kind}"`);
  for (const c of hits.slice(0, limit)) console.log(`  ${c.title} (${c.id})`);
  if (hits.length > limit) console.log(`  ... ${hits.length - limit} more (--limit N)`);
}

const cmd = args._[0];
if (cmd === "cr") cmdCr();
else if (cmd === "card") cmdCard();
else if (cmd === "kind") cmdKind();
else die("usage: lookup.mjs cr <number|id> | cr --search <text> | card <title|id> [--ir] [--rulings] | card --search <text> | kind <effect_kind>");
