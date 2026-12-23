#!/usr/bin/env python3
"""Keep the local copy of netrunnerdb.com's rulings current, and say what changed.

Usage: python3 -I nrdb_rulings.py [--if-due | --status | --repin] [--against-pin]
                                   [--from-html FILE] [--dry-run] [--flags FILE]
                                   [--copy DIR] [--engine DIR] [--catalog DIR]
       python3 -I nrdb_rulings.py --weekly --cards DIR --cards-tag TAG --out DIR
                                   [--issue-body FILE] [--run-url URL] [--from-html FILE]

The copy lives in ../upstream/netrunnerdb-rulings beside the workspace folder
(the main meta checkout's folder, found through git, so this works from a meta
worktree too). It is local only: the rulings' text belongs to Fantasy Flight
Games and Null Signal Games, so it never goes into a repo, a PR, an artifact or
the status page. Ruling text enters a repo only through the cards repo's import
step, scripts/import_rulings.py. Findings and tests paraphrase.

One request fetches https://netrunnerdb.com/en/rulings, which holds every
ruling the card pages do (checked 2026-12-20), after robots.txt is read and
allows it. curl sends its own default User-Agent: nothing names a person or
this project. The page lists rulings under each printing and gives no ruling
ids, so printings are merged by title and a ruling is matched to the last copy
by its question's text.

Files in the copy:
  rulings-page.json       the current copy (what lookup --rulings reads)
  rulings-page.prev.json  the copy before the last fetch
  rulings-page.html       the page as last fetched
TL-rulings-2's card-page copy (nrdb-rulings.json, nrdb-rest.json) is the
baseline the first fetch compares with.

Each write of the copy also writes the flag list, .claude/skills/lookup/
pin-rulings-flags.json in the meta checkout this script is in: for each card,
the cards pin's rulings the site changed, cut, verifies only itself, or no
longer has, and how many of the site's questions the pin lacks. It holds card
ids, ruling numbers and kinds of change, never ruling text, so it can go into
the public meta repo, through a PR. lookup --rulings reads it on a computer
with no copy, and in CI.

  (no flag)    fetch now and report
  --if-due     fetch only when the copy is more than 7 days old, or a card set
               has been released since it was fetched (/sync step 4); when not
               due but the cards pin moved, --repin instead
  --repin      match the copy against the current cards pin again and rewrite
               the flag list, without fetching
  --status     one line on the copy's age, without fetching (status.sh)
  --against-pin  list each difference from the engine's cards pin, not only
               the counts
  --from-html  read a saved page instead of fetching (tests, proofs)
  --dry-run    report without writing the copy or the flag list
  --flags      write the flag list here instead (tests)
  --weekly     the meta repo's weekly workflow: fetch once, compare with the
               cards data checked out at --cards (its data/ folder, at the
               README pin --cards-tag), and write the issue's body.md and a
               comment.md into --out. Names card ids, pin ruling numbers and
               kinds of change only, in the files and the log. Keeps one hash
               per question and answer in the body (a hidden comment) to tell
               what changed since the --issue-body it read. Never touches the
               copy. A stop writes both files saying so and exits 1.

Stop rules: a page with no rulings, fewer than 90% of the last copy's (or last
week's) rulings, verified marks or answers, or more unanswered questions than
it had, is not written: the page has changed shape or lost its marks.

The parsing and matching are TL-rulings-2's (pairs, plain, sim and its
thresholds, from its one-off scripts in ../upstream/netrunnerdb-rulings/
scripts), adapted to the rendered page.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import html.parser
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.robotparser
import zlib
from pathlib import Path

PAGE = "https://netrunnerdb.com/en/rulings"
ROBOTS = "https://netrunnerdb.com/robots.txt"
COPY_NAME = "netrunnerdb-rulings"
STATE, PREV, RAW = "rulings-page.json", "rulings-page.prev.json", "rulings-page.html"
MAX_AGE_DAYS = 7
# A fetch that finds fewer entries than this share of the last copy is not
# written: the page has changed shape or no longer holds every ruling.
MIN_SHARE = 0.9
CAP = 60  # characters of a question the report prints
FLAGS = Path(__file__).resolve().parents[1] / "lookup" / "pin-rulings-flags.json"
ISSUE_TITLE = "Rulings behind netrunnerdb.com"
ISSUE_MAX = 60000  # GitHub caps an issue body or comment at 65,536 characters
STATE_MARK = "nrdb-rulings-state v1"


# ---------- Where things are ----------


def workspace() -> Path:
    here = Path(__file__).resolve().parent
    r = subprocess.run(["git", "-C", str(here), "rev-parse", "--path-format=absolute", "--git-common-dir"],
                       capture_output=True, text=True)
    if r.returncode == 0:
        return Path(r.stdout.strip()).parent
    return here.parents[2]


def inside_git(path: Path) -> bool:
    p = path
    while not p.exists():
        p = p.parent
    r = subprocess.run(["git", "-C", str(p), "rev-parse", "--is-inside-work-tree"], capture_output=True, text=True)
    return r.returncode == 0 and r.stdout.strip() == "true"


# ---------- Text: TL-rulings-2's parse3_lib, for page and card-page text alike ----------


def plain(s: str) -> str:
    s = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", s)
    s = re.sub(r'<span class="icon icon-([a-z-]+)">(</span>)?', r"[\1]", s)
    s = re.sub(r"</?[a-zA-Z][^>]*>", "", s)  # <strong>, <b>, <em> left in the card pages' Markdown
    return s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')


def tokens(s: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", (s or "").lower())


def sim(a: str, b: str) -> float:
    A, B = set(tokens(a)), set(tokens(b))
    return len(A & B) / max(1, len(A | B))


def asks(line: str) -> bool:
    """A line that is a question, even inside quotes or brackets: `...tag?"`."""
    return line.rstrip(" \"')]*_").endswith("?")


def pairs(text: str) -> tuple[str, list[tuple[str, str]]]:
    """An entry as (source header, [(question, answer)]). A note after an
    answer ("Updated (2026.09).") belongs to that answer, not a new question."""
    out: list[tuple[str, str]] = []
    q: list[str] = []
    a: list[str] = []
    header = ""
    for line in plain(text).splitlines():
        s = line.strip()
        if s.startswith("####"):
            header = s[4:].strip()
            continue
        if s.startswith(">"):
            a.append(s.lstrip("> ").strip())
        elif s:
            if a and not asks(s):
                a.append(s)
                continue
            if a:
                out.append((" ".join(q), " ".join(a)))
                q, a = [], []
            q.append(s)
    if q or a:
        out.append((" ".join(q), " ".join(a)))
    return header, out


def ours_pairs(r: dict) -> list[tuple[str, str | None]]:
    """A cards-pin ruling as [(question, answer-or-None)]: the first Q/A, then
    any follow-up questions (answer present, or None where it was cut)."""
    question = r.get("question", "") or ""
    if question.startswith("####"):
        question = question.split("\n", 1)[-1]
    q = plain(question).strip()
    lines = [plain(x).strip() for x in re.split(r"\n\s*", (r.get("answer") or "").strip()) if x.strip()]
    if not q:
        return []
    out, cur_q, cur_a = [], q, []
    for ln in lines:
        if ln.startswith(">"):
            ln = ln.lstrip("> ").strip()
        if asks(ln) and cur_a:
            out.append((cur_q, " ".join(cur_a)))
            cur_q, cur_a = ln, []
        else:
            cur_a.append(ln)
    out.append((cur_q, " ".join(cur_a) or None))
    return out


def norm_title(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


# ---------- The page ----------


class Page(html.parser.HTMLParser):
    """Each `<h4><a id=CODE>Title</a>` printing heading, then its
    `<li class="legality-verified|legality-unverified">` rulings, back to the
    Markdown shape the card pages carried: `####` for the source line, `>` for
    the answer."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.printings: list[dict] = []
        self.entry: dict | None = None
        self.li_depth = 0
        self.entry_depth = 0
        self.heading: dict | None = None
        self.in_title = False
        self.quote = 0
        self.h4 = False
        self.em = False
        self.buf: list[str] = []

    def flush(self) -> None:
        text = re.sub(r"\s+", " ", "".join(self.buf)).strip()
        self.buf = []
        if not text or self.entry is None:
            return
        if self.h4:
            text = "#### " + text
        elif self.quote:
            text = "> " + text
        self.entry["lines"].append(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class") or ""
        if tag == "li":
            self.li_depth += 1
            if self.entry is None and self.heading and cls in ("legality-verified", "legality-unverified"):
                self.entry = {"verified": cls == "legality-verified", "date": None, "lines": []}
                self.entry_depth = self.li_depth
                return
        if self.entry is None:
            if tag == "h4":
                self.heading = {"code": None, "title": ""}
            elif tag == "a" and self.heading is not None and a.get("id") and not self.heading["code"]:
                self.heading["code"] = a["id"]
                self.in_title = True
            return
        if tag in ("p", "li", "br", "h4", "blockquote", "ul", "ol"):
            self.flush()
        if tag == "h4":
            self.h4 = True
        elif tag == "blockquote":
            self.quote += 1
        elif tag == "em" and self.entry["date"] is None and not self.entry["lines"]:
            self.em = True
        elif tag == "li":
            self.buf.append("* ")
        elif tag == "span" and "icon-" in cls:
            m = re.search(r"icon-([a-z-]+)", cls)
            if m:
                self.buf.append(f"[{m.group(1)}]")

    def handle_endtag(self, tag):
        if self.entry is None:
            if tag == "a" and self.in_title:
                self.in_title = False
                if self.heading and self.heading["code"]:
                    self.printings.append({"code": self.heading["code"], "title": self.heading["title"].strip(), "entries": []})
            elif tag == "li":
                self.li_depth -= 1
            return
        if tag == "li" and self.li_depth == self.entry_depth:
            self.flush()
            e = self.entry
            self.entry = None
            self.li_depth -= 1
            if self.printings:
                self.printings[-1]["entries"].append({"date": e["date"], "verified": e["verified"], "text": "\n".join(e["lines"])})
            return
        if tag == "li":
            self.li_depth -= 1
        if tag == "em" and self.em:
            m = re.search(r"\d{4}-\d{2}-\d{2}", "".join(self.buf))
            self.entry["date"] = m.group(0) if m else None
            self.buf = []
            self.em = False
            return
        if tag in ("p", "li", "h4", "blockquote", "ul", "ol"):
            self.flush()
        if tag == "h4":
            self.h4 = False
        elif tag == "blockquote":
            self.quote -= 1

    def handle_data(self, data):
        if self.in_title and self.heading is not None:
            self.heading["title"] += data
        elif self.entry is not None:
            self.buf.append(data)


def parse_page(text: str, catalog_ids: dict[str, str]) -> dict:
    """The page as {key: {title, cardId, printings, rulings}}, printings of one
    title merged and repeated entries kept once."""
    p = Page()
    p.feed(text)
    p.close()
    titles: dict[str, dict] = {}
    for pr in p.printings:
        if not pr["entries"]:
            continue
        nt = norm_title(pr["title"])
        cid = catalog_ids.get(nt)
        key = cid or "title:" + nt.replace(" ", "-")
        rec = titles.setdefault(key, {"title": pr["title"], "cardId": cid, "printings": [], "rulings": []})
        rec["printings"].append(pr["code"])
        seen = {tuple(tokens(r["text"])) for r in rec["rulings"]}
        for e in pr["entries"]:
            if tuple(tokens(e["text"])) in seen:
                continue
            header, ps = pairs(e["text"])
            rec["rulings"].append({"date": e["date"], "verified": e["verified"], "source": header,
                                   "pairs": [{"q": q, "a": a} for q, a in ps], "text": e["text"]})
            seen.add(tuple(tokens(e["text"])))
    return titles


def baseline_from_cardpages(copy: Path) -> dict | None:
    """TL-rulings-2's copy of the card pages (nrdb-rulings.json, nrdb-rest.json),
    in the shape parse_page gives, for the first fetch to compare with."""
    out: dict[str, dict] = {}
    found = False
    for name in ("nrdb-rulings.json", "nrdb-rest.json"):
        f = copy / name
        if not f.exists():
            continue
        found = True
        for cid, rec in json.loads(f.read_text(encoding="utf-8")).items():
            for e in rec.get("pageEntries") or []:
                header, ps = pairs(e["text"])
                r = out.setdefault(cid, {"title": cid, "cardId": cid, "printings": [], "rulings": []})
                r["rulings"].append({"date": None, "verified": bool(e.get("verified")), "source": header,
                                     "pairs": [{"q": q, "a": a} for q, a in ps], "text": e["text"]})
    return out if found else None


# ---------- The engine: our cards, the cards pin's rulings, the tests on them ----------


class Engine:
    """The engine's vendor/cards-data, or with `cards` a cards-data checkout's
    data/ folder (the same layout) at the tag `tag`."""

    def __init__(self, root: Path, cards: Path | None = None, tag: str | None = None) -> None:
        self.root = root
        vendor = cards or root / "vendor" / "cards-data"
        self.tag = None
        self.titles: dict[str, str] = {}  # normalized title -> card id
        self.names: dict[str, str] = {}  # card id -> title
        self.rules: dict[str, list[str]] = {}  # card id -> CR rules its abilities model
        self.rulings_dir = None
        self.coverage: dict = {}
        pin = vendor / "PIN.json"
        if cards is not None:
            if not (vendor / "rules").exists():
                sys.exit(f"nrdb_rulings: {vendor} holds no rules/ folder: give a cards-data checkout's data/ folder.")
            self.tag = tag or "unknown tag"
        elif not pin.exists():
            return
        else:
            self.tag = json.loads(pin.read_text()).get("tag")
        rules = vendor / "rules" if (vendor / "rules" / "pool.json").exists() else vendor
        self.rulings_dir = vendor / "rulings" / "rulings" if (vendor / "rulings" / "rulings").exists() else vendor / "rulings"
        for side in ("corp", "runner"):
            for f in sorted((rules / side).glob("*/*.json")):
                try:
                    c = json.loads(f.read_text(encoding="utf-8"))
                except ValueError:
                    continue
                if not isinstance(c, dict) or "id" not in c:
                    continue
                self.titles[norm_title(c.get("title", c["id"]))] = c["id"]
                self.names[c["id"]] = c.get("title", c["id"])
                rs = sorted({a["rule"] for a in c.get("abilities") or [] if isinstance(a, dict) and a.get("rule")})
                self.rules[c["id"]] = rs
        cov = root / "tests" / "generated" / "rulings-coverage.json"
        self.coverage = json.loads(cov.read_text()).get("rulings", {}) if cov.exists() else {}

    def ruled_cards(self) -> list[str]:
        """The cards the pin holds rulings on."""
        return sorted(f.stem for f in self.rulings_dir.glob("*.json")) if self.rulings_dir else []

    def pin_rulings(self, cid: str | None) -> list[dict]:
        if not cid or not self.rulings_dir:
            return []
        f = self.rulings_dir / f"{cid}.json"
        return json.loads(f.read_text(encoding="utf-8")).get("rulings", []) if f.exists() else []

    def current_rulings(self, cid: str | None) -> list[tuple[int, dict]]:
        """(n, ruling) for the pin's rulings still in force. The cards import
        keeps a ruling the site replaced in its place, with `supersededBy`, so
        `card#n` never moves: skip it here, and the site is compared with the
        ruling that replaced it."""
        return [(n, r) for n, r in enumerate(self.pin_rulings(cid), 1) if "supersededBy" not in r]


def match_pin(engine: Engine, cid: str | None, q: str, a: str, verified: bool) -> dict:
    """How one site pair stands against the cards pin, by TL-rulings-2's
    thresholds: `same`, `answer differs`, `answer cut in the pin`, or `not in
    the pin`; with the pin's ruling (`card#n`) and whether only the site marks
    it verified. Where two pin rulings ask the same question, the one that
    answers it wins: an old ruling often ends in a cut-off question that a
    later ruling answers."""
    best = None
    for n, r in engine.current_rulings(cid):
        ops = ours_pairs(r)
        if not ops and r.get("text"):
            t = plain(r["text"]).strip()
            s = sim(t, f"{q} {a}")
            if s >= 0.4 and (best is None or (s, True) > best[0]):
                best = ((s, True), n, "same", r)
            continue
        for oq, oa in ops:
            s = sim(oq, q)
            rank = (s, oa is not None)
            if s < 0.6 or (best is not None and rank <= best[0]):
                continue
            kind = "answer cut in the pin" if oa is None else ("same" if sim(oa, a) >= 0.5 else "answer differs")
            best = (rank, n, kind, r)
    if best is None:
        return {"pin": None, "kind": "not in the pin", "verifiedOnlyOnSite": verified}
    _, n, kind, r = best
    return {"pin": f"{cid}#{n}", "kind": kind, "verifiedOnlyOnSite": verified and r.get("rulesTeamVerified") is not True}


def annotate(titles: dict, engine: Engine) -> None:
    for rec in titles.values():
        for r in rec["rulings"]:
            for p in r["pairs"]:
                p["pinMatch"] = match_pin(engine, rec["cardId"], p["q"], p["a"], r["verified"])


# ---------- What changed ----------


def flat(rec: dict | None) -> list[dict]:
    if not rec:
        return []
    return [{**p, "verified": r["verified"], "date": r["date"], "source": r["source"]} for r in rec["rulings"] for p in r["pairs"]]


def diff(old: dict, new: dict) -> list[dict]:
    """Pair by pair: `new`, `changed` (question or answer text), `verified`
    (marked verified since), `unverified`, and `gone`. A pair is the same pair
    when its question has the same words, or else the closest question at
    TL-rulings-2's 0.6."""
    changes = []
    for key in sorted(set(old) | set(new)):
        olds, news = flat(old.get(key)), flat(new.get(key))
        free = list(range(len(olds)))
        matched: list[tuple[dict, dict | None]] = []
        rest = []
        for p in news:
            i = next((i for i in free if tokens(olds[i]["q"]) == tokens(p["q"])), None)
            if i is None:
                rest.append(p)
            else:
                free.remove(i)
                matched.append((p, olds[i]))
        for p in rest:
            cands = [(sim(olds[i]["q"], p["q"]), i) for i in free]
            s, i = max(cands, default=(0, None))
            if i is not None and s >= 0.6:
                free.remove(i)
                matched.append((p, olds[i]))
            else:
                matched.append((p, None))
        rec = new.get(key) or old.get(key)
        base = {"key": key, "title": rec["title"], "cardId": rec["cardId"]}
        for p, o in matched:
            if o is None:
                changes.append({**base, "kind": "new", "now": p})
                continue
            if tokens(p["q"]) != tokens(o["q"]) or tokens(p["a"]) != tokens(o["a"]):
                changes.append({**base, "kind": "changed", "now": p, "was": o})
            if p["verified"] and not o["verified"]:
                changes.append({**base, "kind": "verified", "now": p, "was": o})
            elif o["verified"] and not p["verified"]:
                changes.append({**base, "kind": "unverified", "now": p, "was": o})
        for i in free:
            changes.append({**base, "kind": "gone", "was": olds[i]})
    return changes


def short(s: str | None) -> str:
    s = re.sub(r"\s+", " ", s or "").strip()
    return s if len(s) <= CAP else s[: CAP - 1].rstrip() + "…"


def tests_for(engine: Engine, cid: str | None, p: dict) -> tuple[str | None, list[str]]:
    m = p.get("pinMatch") or match_pin(engine, cid, p["q"], p["a"], p["verified"])
    if not m["pin"]:
        return None, []
    return m["pin"], engine.coverage.get(m["pin"], [])


def tally(titles: dict) -> dict:
    """What the stop rules compare: rulings, titles, verified marks, and
    questions with and without an answer."""
    rulings = [x for r in titles.values() for x in r["rulings"]]
    ps = [p for x in rulings for p in x["pairs"]]
    return {"entries": len(rulings), "titles": len(titles), "verified": sum(1 for x in rulings if x["verified"]),
            "answers": sum(1 for p in ps if (p["a"] or "").strip()),
            "unanswered": sum(1 for p in ps if not (p["a"] or "").strip())}


def parse_stop(old: dict | None, new: dict, since: str) -> str | None:
    """Why this parse is not to be trusted, or None. `old` is the last copy's
    tally; the baseline from TL-rulings-2's card pages carries entries only."""
    if new["entries"] == 0:
        return "the page holds no rulings"
    old = old or {}
    for key, word in (("entries", "rulings"), ("verified", "verified marks"), ("answers", "answers")):
        if old.get(key) and new[key] < MIN_SHARE * old[key]:
            return (f"the page holds {new[key]} {word}, against {old[key]} in {since}:"
                    f" the page may no longer hold every card's rulings or their marks")
    if old.get("unanswered") is not None and new["unanswered"] > old["unanswered"]:
        return (f"the page holds {new['unanswered']} questions with no answer, against {old['unanswered']} in {since}:"
                " the page may have changed shape")
    return None


LABEL = {"new": "new ruling", "changed": "changed answer", "verified": "newly verified",
         "unverified": "verified mark removed", "gone": "gone from the site"}


def report_changes(changes: list[dict], engine: Engine) -> None:
    by = {k: sum(1 for c in changes if c["kind"] == k) for k in LABEL}
    print(f"   Since the last copy: {by['new']} new, {by['changed']} changed, {by['verified']} newly verified, "
          f"{by['unverified']} verified mark removed, {by['gone']} gone.")
    for c in changes:
        p = c.get("now") or c["was"]
        who = f"{c['title']} ({c['cardId']})" if c["cardId"] else f"{c['title']} (not in our catalog)"
        mark = "verified" if p["verified"] else "not verified"
        print(f"   - {LABEL[c['kind']]} · {who} · {p.get('date') or 'no date'} · {mark} · {short(p.get('source')) or 'no source line'}")
        print(f"       Q: {short(p['q'])}")
        if c["kind"] in ("changed", "gone", "verified", "unverified"):
            pin, tests = tests_for(engine, c["cardId"], c.get("was") or p)
        else:
            pin, tests = tests_for(engine, c["cardId"], p)
        rules = engine.rules.get(c["cardId"] or "", [])
        print(f"       cards pin: {pin or 'not in it'} · tests on it: {len(tests)}"
              f" · card's abilities model: {', '.join('CR ' + r for r in rules) or 'none named'}")
        for t in tests:
            print(f"         {t}")
    if changes:
        print("   Report these together as one \"rulings update\" findings row (the sync skill's step 4 says how):"
              " the cards, the tests listed, and each change paraphrased. Quote no ruling text into a repo, PR or page.")


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def report_pin(titles: dict, engine: Engine, detail: bool) -> None:
    ps = [(rec, p, r) for rec in titles.values() for r in rec["rulings"] for p in r["pairs"]]
    kinds = {k: [x for x in ps if x[1]["pinMatch"]["kind"] == k] for k in ("not in the pin", "answer differs", "answer cut in the pin")}
    ver = [x for x in ps if x[1]["pinMatch"]["kind"] != "not in the pin" and x[1]["pinMatch"]["verifiedOnlyOnSite"]]
    print(f"   Against the cards pin ({engine.tag or 'no engine vendor/'}): {len(kinds['not in the pin'])} question-and-answer pairs not in it"
          f" ({plural(len({x[0]['title'] for x in kinds['not in the pin']}), 'title')}), {len(kinds['answer differs'])} answers differ,"
          f" {len(kinds['answer cut in the pin'])} answers the pin cuts, {len(ver)} marked verified only on the site."
          f" The cards repo's scripts/import_rulings.py brings them in.{'' if detail else ' (--against-pin lists them)'}")
    if not detail:
        return
    for name, xs in (*kinds.items(), ("verified only on the site", ver)):
        print(f"   {name} ({len(xs)}):")
        for rec, p, r in xs:
            pin = p["pinMatch"]["pin"]
            print(f"     {rec['title']}{f' ({pin})' if pin else ''} · {r['date'] or 'no date'} · Q: {short(p['q'])}")


# ---------- The flag list: what lookup warns of without the copy ----------

FLAG_WORDS = {"changed": "changed answer", "cut": "answer cut in the pin", "verified": "verified only on the site",
              "gone": "gone (no site ruling matches it)"}


def pin_flags(titles: dict, engine: Engine) -> dict:
    """{card id: {"rulings": {"n": [kinds]}, "new": count}} for every card whose
    pin rulings differ from the site: `changed` (the site answers otherwise),
    `cut` (the pin cut an answer the site gives), `verified` (only the site
    marks it rules-team verified), `gone` (no site question matches it:
    replaced, removed, or worded too differently for the 0.6 match), and
    `new`, the site's questions the pin lacks. A pin ruling marked
    `supersededBy` is never flagged. Ids, numbers and kinds only."""
    site: dict[str, dict[str, set]] = {}
    new: dict[str, int] = {}
    for rec in titles.values():
        cid = rec["cardId"]
        if not cid:
            continue
        for r in rec["rulings"]:
            for p in r["pairs"]:
                m = p["pinMatch"]
                if not m["pin"]:
                    new[cid] = new.get(cid, 0) + 1
                    continue
                ks = site.setdefault(cid, {}).setdefault(m["pin"].rsplit("#", 1)[1], set())
                if m["kind"] == "answer differs":
                    ks.add("changed")
                elif m["kind"] == "answer cut in the pin":
                    ks.add("cut")
                if m["verifiedOnlyOnSite"]:
                    ks.add("verified")
    out: dict[str, dict] = {}
    for cid in sorted(set(engine.ruled_cards()) | set(new)):
        rulings = {}
        for n, _ in engine.current_rulings(cid):
            ks = site.get(cid, {}).get(str(n))
            if ks is None:
                rulings[str(n)] = ["gone"]
            elif ks:
                rulings[str(n)] = sorted(ks)
        entry: dict = {}
        if rulings:
            entry["rulings"] = rulings
        if new.get(cid):
            entry["new"] = new[cid]
        if entry:
            out[cid] = entry
    return out


def render_flags(cards: dict, tag: str | None, as_of: str) -> str:
    head = {"about": "Cards pin rulings netrunnerdb.com has changed, cut, verified, or no longer has, and how many of"
                     " the site's questions the pin lacks. Written by .claude/skills/sync/nrdb_rulings.py from the"
                     " local copy of netrunnerdb.com/en/rulings; read by lookup --rulings when there is no copy."
                     " Card ids, ruling numbers and kinds only: no ruling text goes in this repo.",
            "kinds": FLAG_WORDS, "cardsTag": tag, "asOf": as_of}
    lines = ["{"] + [f" {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}," for k, v in head.items()] + [' "cards": {']
    items = list(cards.items())
    for i, (cid, v) in enumerate(items):
        lines.append(f"  {json.dumps(cid)}: {json.dumps(v, separators=(', ', ': '))}{',' if i < len(items) - 1 else ''}")
    lines += [" }", "}"]
    return "\n".join(lines) + "\n"


def write_flags(path: Path, titles: dict, engine: Engine, fetched: str) -> None:
    """Rewrite the flag list when what it flags changed, and say so: the change
    goes into the meta repo through a PR."""
    if not engine.tag:
        print("   No engine vendor/ data: the flag list is unchanged.")
        return
    cards = pin_flags(titles, engine)
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    if old and old.get("cards") == cards and old.get("cardsTag") == engine.tag:
        print(f"   Flag list unchanged: {plural(len(cards), 'card')} flagged against cards {engine.tag}.")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_flags(cards, engine.tag, fetched[:10]), encoding="utf-8")
    was = f"was {plural(len(old.get('cards') or {}), 'card')} against cards {old.get('cardsTag')}" if old else "new file"
    print(f"   Flag list changed: {plural(len(cards), 'card')} flagged against cards {engine.tag} ({was})."
          f" Ship {path.name} through a meta PR (/sync step 4).")


# ---------- The weekly issue: hashes, not text ----------


def h3(s: str | None) -> bytes:
    """Three bytes of a question's or answer's words: tells a change, holds no text."""
    return hashlib.sha256(" ".join(tokens(s or "")).encode()).digest()[:3]


def pack_state(titles: dict, counts: dict) -> str:
    cards = {}
    for key, rec in sorted(titles.items()):
        b = bytearray()
        for r in rec["rulings"]:
            for p in r["pairs"]:
                b += h3(p["q"]) + h3(p["a"]) + bytes([1 if r["verified"] else 0])
        cards[key] = base64.b64encode(bytes(b)).decode()
    blob = zlib.compress(json.dumps({"counts": counts, "cards": cards}, separators=(",", ":")).encode(), 9)
    return f"<!-- {STATE_MARK} {base64.b64encode(blob).decode()} -->"


def unpack_state(body: str) -> dict | None:
    m = re.search(r"<!-- " + re.escape(STATE_MARK) + r" ([A-Za-z0-9+/=]+) -->", body or "")
    if not m:
        return None
    try:
        d = json.loads(zlib.decompress(base64.b64decode(m.group(1))))
    except (ValueError, zlib.error):
        return None
    cards = {}
    for key, b64 in d.get("cards", {}).items():
        b = base64.b64decode(b64)
        cards[key] = [(b[i:i + 3], b[i + 3:i + 6], bool(b[i + 6])) for i in range(0, len(b) - 6, 7)]
    return {"counts": d.get("counts") or {}, "cards": cards}


WEEK_WORDS = {"new": "new", "changed": "changed answer", "verified": "newly verified",
              "unverified": "verified mark removed", "gone": "gone"}


def hash_diff(old: dict, titles: dict) -> list[dict]:
    """Since last week, by the hashes: a question with the same words is the
    same question. A reworded question shows as one gone and one new."""
    out = []
    for key in sorted(set(old) | set(titles)):
        rec = titles.get(key)
        news = [(h3(p["q"]), h3(p["a"]), r["verified"], p["pinMatch"]["pin"])
                for r in (rec or {}).get("rulings", []) for p in r["pairs"]]
        olds = list(old.get(key, []))
        free = list(range(len(olds)))
        cid = rec["cardId"] if rec else (None if key.startswith("title:") else key)
        base = {"key": key, "cardId": cid}
        for q, a, v, pin in news:
            i = next((i for i in free if olds[i][0] == q and olds[i][1] == a), None)
            if i is None:
                i = next((i for i in free if olds[i][0] == q), None)
            if i is None:
                out.append({**base, "kind": "new", "pin": pin})
                continue
            free.remove(i)
            if olds[i][1] != a:
                out.append({**base, "kind": "changed", "pin": pin})
            if v and not olds[i][2]:
                out.append({**base, "kind": "verified", "pin": pin})
            elif olds[i][2] and not v:
                out.append({**base, "kind": "unverified", "pin": pin})
        out += [{**base, "kind": "gone", "pin": None} for _ in free]
    return out


def flag_cell(entry: dict) -> str:
    words = {"changed": "changed answer", "cut": "cut", "verified": "verified only on the site", "gone": "gone"}
    return "; ".join(f"#{n} {', '.join(words[k] for k in ks)}" for n, ks in entry.get("rulings", {}).items()) or "—"


def fit(lines: list[str], room: int, more: str) -> list[str]:
    out, used = [], 0
    for i, ln in enumerate(lines):
        if used + len(ln) + 1 > room:
            return out + [more.format(n=len(lines) - i)]
        out.append(ln)
        used += len(ln) + 1
    return out


def issue_body(flags: dict, counts: dict, changes: list[dict] | None, engine: Engine, when: str,
               run_url: str, status: str, state: str) -> str:
    def total(kind):
        return sum(1 for e in flags.values() for ks in e.get("rulings", {}).values() if kind in ks)
    new = sum(e.get("new", 0) for e in flags.values())
    head = [
        state,
        f"The weekly comparison of {PAGE} with the cards data at the README pin (cards {engine.tag}),"
        " by `.github/workflows/rulings-behind.yml`. It names card ids, cards pin ruling numbers and kinds of"
        " change only, never ruling text: read the rulings on the site, or with"
        " `lookup card <id> --rulings` on a computer with the local copy. The cards repo's `scripts/import_rulings.py` brings them in.",
        "",
        f"<!-- status -->**Last run:** {when}, [run]({run_url}): {status}<!-- /status -->",
        "",
        f"## Against the cards pin ({engine.tag})",
        "",
        f"- The site: {counts['entries']} rulings on {counts['titles']} cards, {counts['verified']} verified,"
        f" {counts['answers'] + counts['unanswered']} questions.",
        f"- Cards pin rulings behind it: {total('changed')} with a changed answer, {total('cut')} with an answer cut,"
        f" {total('verified')} verified only on the site, {total('gone')} gone (no site question matches them:"
        " replaced, removed, or worded too differently to match).",
        f"- New: {new} site questions on {sum(1 for e in flags.values() if e.get('new'))} cards that the pin lacks.",
        "",
        "## Since last week",
        "",
    ]
    if changes is None:
        head.append("First run: nothing to compare with yet.")
    else:
        by = {k: sum(1 for c in changes if c["kind"] == k) for k in WEEK_WORDS}
        head.append(", ".join(f"{by[k]} {w}" for k, w in WEEK_WORDS.items()) + ".")
        rows = []
        for c in changes:
            pin = f" (pin {c['pin']})" if c.get("pin") else ""
            rows.append(f"- {c['cardId'] or c['key']}: {WEEK_WORDS[c['kind']]}{pin}")
        head += fit(rows, 8000, "- …and {n} more: the run's log lists them all.")
    head += ["", f"## By card ({len(flags)})", "", "| Card | Cards pin rulings behind the site | New on the site |", "|---|---|---|"]
    rows = [f"| {cid} | {flag_cell(e)} | {e.get('new', 0)} |" for cid, e in flags.items()]
    room = ISSUE_MAX - sum(len(x) + 1 for x in head) - 200
    return "\n".join(head + fit(rows, room, "| …and {n} more cards | the run's log lists them all | |")) + "\n"


def stopped_body(last: str, msg: str, when: str, run_url: str) -> str:
    status = f"<!-- status -->**Last run:** {when}, [run]({run_url}): **stopped.** {msg}<!-- /status -->"
    if "<!-- status -->" in (last or ""):
        return re.sub(r"<!-- status -->.*?<!-- /status -->", lambda _: status, last, count=1, flags=re.S)
    return f"The weekly comparison of {PAGE} with the cards data at the README pin.\n\n{status}\n"


def weekly(args: dict, engine: Engine, now: dt.datetime) -> int:
    out = Path(args.get("--out") or "")
    if not args.get("--out"):
        sys.exit("nrdb_rulings: --weekly needs --out DIR.")
    out.mkdir(parents=True, exist_ok=True)
    f = Path(args["--issue-body"]) if args.get("--issue-body") else None
    last = f.read_text(encoding="utf-8") if f and f.exists() else ""
    prev = unpack_state(last)
    when = now.date().isoformat()
    run_url = args.get("--run-url") or "(local run)"

    def stop(msg: str) -> int:
        msg = msg.removeprefix("nrdb_rulings: ")
        (out / "body.md").write_text(stopped_body(last, msg, when, run_url), encoding="utf-8")
        (out / "comment.md").write_text(f"Stopped on {when} ([run]({run_url})): {msg}\n\nLast week's"
                                        " comparison stays in the body. Ask Nathaniel.\n", encoding="utf-8")
        print(f"Stopped: {msg}", file=sys.stderr)
        return 1

    try:
        with tempfile.TemporaryDirectory() as tmp:
            text = Path(args["--from-html"]).read_text(encoding="utf-8") if args.get("--from-html") else fetch(Path(tmp))
    except SystemExit as e:
        return stop(str(e.code))
    try:
        titles = parse_page(text, engine.titles)
        annotate(titles, engine)
    except Exception as e:  # the page no longer parses: a stop, said in the issue
        return stop(f"the page no longer parses ({type(e).__name__}). Not updating the comparison.")
    c = tally(titles)
    why = parse_stop(prev["counts"] if prev else None, c, "last week's run")
    if why:
        return stop(f"{why}. Not updating the comparison.")
    flags = pin_flags(titles, engine)
    changes = hash_diff(prev["cards"], titles) if prev else None
    ok = f"{c['entries']} rulings on {c['titles']} cards, {len(flags)} cards behind the pin."
    body = issue_body(flags, c, changes, engine, when, run_url, ok, pack_state(titles, c))
    (out / "body.md").write_text(body, encoding="utf-8")
    if changes is None:
        week = "first run, nothing to compare with yet"
    else:
        by = {k: sum(1 for x in changes if x["kind"] == k) for k in WEEK_WORDS}
        week = ", ".join(f"{by[k]} {w}" for k, w in WEEK_WORDS.items())
    lines = [f"Run of {when} ([run]({run_url})): {ok} Since last week: {week}."]
    lines += fit([f"- {x['cardId'] or x['key']}: {WEEK_WORDS[x['kind']]}" for x in changes or []], 20000,
                 "- …and {n} more: the run's log lists them all.")
    (out / "comment.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    # The log: ids, numbers and kinds only.
    print(f"netrunnerdb.com rulings against cards {engine.tag}: {ok}")
    print(f"Since last week: {week}.")
    for x in changes or []:
        print(f"  {x['cardId'] or x['key']}: {WEEK_WORDS[x['kind']]}{' (pin ' + x['pin'] + ')' if x.get('pin') else ''}")
    for cid, e in flags.items():
        print(f"  behind: {cid}: {flag_cell(e)}; new on the site: {e.get('new', 0)}")
    print(f"Wrote {out / 'body.md'} and {out / 'comment.md'}.")
    return 0


# ---------- Due or not ----------


def read_state(copy: Path) -> dict | None:
    f = copy / STATE
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def released_sets(catalog: Path, today: dt.date) -> list[str] | None:
    """Card sets in NSG's catalog clone released by today, read at what was
    fetched (@{u}) when the clone has one, so a sync sees a set before pulling."""
    if not catalog.exists():
        return None
    r = subprocess.run(["git", "-C", str(catalog), "show", "@{u}:v2/card_sets.json"], capture_output=True, text=True)
    text = r.stdout if r.returncode == 0 else None
    if text is None:
        f = catalog / "v2" / "card_sets.json"
        if not f.exists():
            return None
        text = f.read_text(encoding="utf-8")
    try:
        sets = json.loads(text)
    except ValueError:
        return None
    return sorted(s["id"] for s in sets if s.get("date_release") and s["date_release"] <= today.isoformat())


def due(state: dict | None, released: list[str] | None, now: dt.datetime) -> tuple[bool, str]:
    if state is None:
        return True, "no copy of the rulings page yet"
    fetched = dt.datetime.fromisoformat(state["fetched"])
    days = (now - fetched).total_seconds() / 86400
    new_sets = sorted(set(released or []) - set(state.get("releasedSets") or [])) if state.get("releasedSets") is not None else []
    age = f"fetched {fetched.date().isoformat()} ({int(days)} day{'s' if int(days) != 1 else ''} ago)"
    if new_sets:
        return True, f"{age}; card set released since: {', '.join(new_sets)}"
    if days > MAX_AGE_DAYS:
        return True, f"{age}, more than {MAX_AGE_DAYS} days"
    return False, age


# ---------- Fetching ----------


def curl(url: str, dest: Path) -> int:
    r = subprocess.run(["curl", "-sS", "--max-time", "120", "-o", str(dest), "-w", "%{http_code}", url],
                       capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"nrdb_rulings: fetching {url} failed: {r.stderr.strip()}")
    return int(r.stdout or 0)


def fetch(tmp: Path) -> str:
    robots = tmp / "robots.txt"
    code = curl(ROBOTS, robots)
    if code != 200:
        sys.exit(f"nrdb_rulings: {ROBOTS} answered {code}; not fetching. Ask Nathaniel (TL-rulings-refresh's stop rule).")
    rp = urllib.robotparser.RobotFileParser()
    rp.parse(robots.read_text(encoding="utf-8", errors="replace").splitlines())
    if not rp.can_fetch("curl", PAGE):
        sys.exit(f"nrdb_rulings: robots.txt disallows {PAGE}; not fetching. Ask Nathaniel (TL-rulings-refresh's stop rule).")
    page = tmp / RAW
    code = curl(PAGE, page)
    if code != 200:
        sys.exit(f"nrdb_rulings: {PAGE} answered {code}: the site refuses the fetch. Ask Nathaniel (TL-rulings-refresh's stop rule).")
    return page.read_text(encoding="utf-8")


# ---------- Main ----------


def main(argv: list[str]) -> int:
    flags = {"--if-due", "--status", "--against-pin", "--dry-run", "--repin", "--weekly"}
    opts = {"--from-html", "--copy", "--engine", "--catalog", "--flags", "--cards", "--cards-tag",
            "--issue-body", "--out", "--run-url"}
    on: set[str] = set()
    args: dict[str, str] = {}
    it = iter(argv)
    for a in it:
        if a in flags:
            on.add(a)
        elif a in opts:
            args[a] = next(it, "")
        else:
            print((__doc__ or "").split("\n\n")[1], file=sys.stderr)
            return 2
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    if "--weekly" in on:
        if not args.get("--cards"):
            sys.exit("nrdb_rulings: --weekly needs --cards DIR (a cards-data checkout's data/ folder).")
        return weekly(args, Engine(Path("."), Path(args["--cards"]).resolve(), args.get("--cards-tag")), now)
    ws = workspace()
    copy = Path(args.get("--copy") or ws.parent / "upstream" / COPY_NAME).resolve()
    engine = Engine(Path(args.get("--engine") or ws / "netrunner-engine").resolve())
    catalog = Path(args.get("--catalog") or ws.parent / "upstream" / "netrunner-cards-json")
    flag_file = Path(args.get("--flags") or FLAGS)
    state = read_state(copy)
    released = released_sets(catalog, now.date())
    is_due, why = due(state, released, now)

    if "--status" in on:
        if state is None and not copy.exists():
            print("netrunnerdb.com rulings copy: none on this computer (../upstream/netrunnerdb-rulings)")
        else:
            print(f"netrunnerdb.com rulings copy: {why}; {'is due: /sync step 4 refreshes it' if is_due else 'fresh'}")
        return 0
    repin = "--repin" in on or ("--if-due" in on and not is_due and state is not None
                                and engine.tag and state.get("cardsTag") not in (None, engine.tag))
    if "--if-due" in on and not is_due and not repin:
        print(f"netrunnerdb.com rulings copy is fresh ({why}): not fetching.")
        return 0
    if inside_git(copy):
        sys.exit(f"nrdb_rulings: {copy} is inside a git repository. The copy stays outside every repo.")
    if repin:
        if state is None:
            sys.exit("nrdb_rulings: --repin needs a copy; there is none yet.")
        if not engine.tag:
            sys.exit("nrdb_rulings: --repin needs the engine's vendor/ cards data (npm run fetch-cards); the copy is unchanged.")
        titles = state["titles"]
        annotate(titles, engine)
        print(f"netrunnerdb.com rulings copy ({why}) matched again against cards {engine.tag}"
              f" (it was matched against {state.get('cardsTag')}), without fetching.")
        report_pin(titles, engine, "--against-pin" in on)
        if "--dry-run" in on:
            print("   --dry-run: the copy and the flag list are unchanged.")
            return 0
        state["cardsTag"] = engine.tag
        (copy / STATE).write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
        write_flags(flag_file, titles, engine, state["fetched"])
        return 0

    with tempfile.TemporaryDirectory() as tmp:
        text = Path(args["--from-html"]).read_text(encoding="utf-8") if args.get("--from-html") else fetch(Path(tmp))
    titles = parse_page(text, engine.titles)
    annotate(titles, engine)
    c = tally(titles)
    if state is not None:
        old, since = state["titles"], f"the copy of {state['fetched'][:10]}"
        old_tally = tally(old)
    else:
        old, since = baseline_from_cardpages(copy) or {}, "TL-rulings-2's card pages"
        old_tally = {"entries": sum(len(r["rulings"]) for r in old.values())}
    stop = parse_stop(old_tally, c, since)
    if stop:
        sys.exit(f"nrdb_rulings: {stop}. Not writing the copy. Ask Nathaniel (TL-rulings-refresh's stop rule).")
    print(f"netrunnerdb.com rulings: {c['entries']} entries on {c['titles']} titles, {c['verified']} verified; compared with {since}.")
    report_changes(diff(old, titles), engine)
    report_pin(titles, engine, "--against-pin" in on)
    if "--dry-run" in on:
        print("   --dry-run: the copy and the flag list are unchanged.")
        return 0
    copy.mkdir(parents=True, exist_ok=True)
    if (copy / STATE).exists():
        os.replace(copy / STATE, copy / PREV)
    if not args.get("--from-html"):
        (copy / RAW).write_text(text, encoding="utf-8")
    new_state = {"source": PAGE, "fetched": now.isoformat(), "fromFile": "--from-html" in args,
                 "cardsTag": engine.tag, "releasedSets": released, "titles": titles}
    (copy / STATE).write_text(json.dumps(new_state, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"   Wrote {copy / STATE} (local only).")
    write_flags(flag_file, titles, engine, new_state["fetched"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
