#!/usr/bin/env python3
"""Keep the local copy of netrunnerdb.com's rulings current, and say what changed.

Usage: python3 -I nrdb_rulings.py [--if-due | --status] [--against-pin]
                                   [--from-html FILE] [--dry-run]
                                   [--copy DIR] [--engine DIR] [--catalog DIR]

The copy lives in ../upstream/netrunnerdb-rulings beside the workspace folder
(the main meta checkout's folder, found through git, so this works from a meta
worktree too). It is local only: the rulings' text belongs to Fantasy Flight
Games and Null Signal Games, so it never goes into a repo, a PR, an artifact or
the status page. Ruling text enters a repo only through TL-rulings-3's import
step in the cards repo. Findings and tests paraphrase.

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

  (no flag)    fetch now and report
  --if-due     fetch only when the copy is more than 7 days old, or a card set
               has been released since it was fetched (/sync step 4)
  --status     one line on the copy's age, without fetching (status.sh)
  --against-pin  list each difference from the engine's cards pin, not only
               the counts
  --from-html  read a saved page instead of fetching (tests, proofs)
  --dry-run    report without writing the copy

The parsing and matching are TL-rulings-2's (pairs, plain, sim and its
thresholds, from its one-off scripts in ../upstream/netrunnerdb-rulings/
scripts), adapted to the rendered page.
"""

from __future__ import annotations

import datetime as dt
import html.parser
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.robotparser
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
    def __init__(self, root: Path) -> None:
        self.root = root
        vendor = root / "vendor" / "cards-data"
        self.tag = None
        self.titles: dict[str, str] = {}  # normalized title -> card id
        self.names: dict[str, str] = {}  # card id -> title
        self.rules: dict[str, list[str]] = {}  # card id -> CR rules its abilities model
        self.rulings_dir = None
        pin = vendor / "PIN.json"
        if not pin.exists():
            return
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

    def pin_rulings(self, cid: str | None) -> list[dict]:
        if not cid or not self.rulings_dir:
            return []
        f = self.rulings_dir / f"{cid}.json"
        return json.loads(f.read_text(encoding="utf-8")).get("rulings", []) if f.exists() else []


def match_pin(engine: Engine, cid: str | None, q: str, a: str, verified: bool) -> dict:
    """How one site pair stands against the cards pin, by TL-rulings-2's
    thresholds: `same`, `answer differs`, `answer cut in the pin`, or `not in
    the pin`; with the pin's ruling (`card#n`) and whether only the site marks
    it verified."""
    best = None
    for n, r in enumerate(engine.pin_rulings(cid), 1):
        ops = ours_pairs(r)
        if not ops and r.get("text"):
            t = plain(r["text"]).strip()
            s = sim(t, f"{q} {a}")
            if s >= 0.4 and (best is None or s > best[0]):
                best = (s, n, "same", r)
            continue
        for oq, oa in ops:
            s = sim(oq, q)
            if s < 0.6 or (best is not None and s <= best[0]):
                continue
            kind = "answer cut in the pin" if oa is None else ("same" if sim(oa, a) >= 0.5 else "answer differs")
            best = (s, n, kind, r)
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


def counts(titles: dict) -> tuple[int, int, int]:
    entries = sum(len(r["rulings"]) for r in titles.values())
    verified = sum(1 for r in titles.values() for x in r["rulings"] if x["verified"])
    return entries, len(titles), verified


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
        print("   Each change above is a findings row: owned by the CR audit area of its rule (the card's abilities name"
              " the rules they model), paraphrased, naming the tests listed. Quote no ruling text into a repo, PR or page.")


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def report_pin(titles: dict, engine: Engine, detail: bool) -> None:
    ps = [(rec, p, r) for rec in titles.values() for r in rec["rulings"] for p in r["pairs"]]
    kinds = {k: [x for x in ps if x[1]["pinMatch"]["kind"] == k] for k in ("not in the pin", "answer differs", "answer cut in the pin")}
    ver = [x for x in ps if x[1]["pinMatch"]["kind"] != "not in the pin" and x[1]["pinMatch"]["verifiedOnlyOnSite"]]
    print(f"   Against the cards pin ({engine.tag or 'no engine vendor/'}): {len(kinds['not in the pin'])} question-and-answer pairs not in it"
          f" ({plural(len({x[0]['title'] for x in kinds['not in the pin']}), 'title')}), {len(kinds['answer differs'])} answers differ,"
          f" {len(kinds['answer cut in the pin'])} answers the pin cuts, {len(ver)} marked verified only on the site."
          f" TL-rulings-3 imports them.{'' if detail else ' (--against-pin lists them)'}")
    if not detail:
        return
    for name, xs in (*kinds.items(), ("verified only on the site", ver)):
        print(f"   {name} ({len(xs)}):")
        for rec, p, r in xs:
            pin = p["pinMatch"]["pin"]
            print(f"     {rec['title']}{f' ({pin})' if pin else ''} · {r['date'] or 'no date'} · Q: {short(p['q'])}")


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
    flags = {"--if-due", "--status", "--against-pin", "--dry-run"}
    opts = {"--from-html", "--copy", "--engine", "--catalog"}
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
    ws = workspace()
    copy = Path(args.get("--copy") or ws.parent / "upstream" / COPY_NAME).resolve()
    engine = Engine(Path(args.get("--engine") or ws / "netrunner-engine").resolve())
    catalog = Path(args.get("--catalog") or ws.parent / "upstream" / "netrunner-cards-json")
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    state = read_state(copy)
    released = released_sets(catalog, now.date())
    is_due, why = due(state, released, now)

    if "--status" in on:
        if state is None and not copy.exists():
            print("netrunnerdb.com rulings copy: none on this computer (../upstream/netrunnerdb-rulings)")
        else:
            print(f"netrunnerdb.com rulings copy: {why}; {'is due: /sync step 4 refreshes it' if is_due else 'fresh'}")
        return 0
    if "--if-due" in on and not is_due:
        print(f"netrunnerdb.com rulings copy is fresh ({why}): not fetching.")
        return 0
    if inside_git(copy):
        sys.exit(f"nrdb_rulings: {copy} is inside a git repository. The copy stays outside every repo.")

    with tempfile.TemporaryDirectory() as tmp:
        text = Path(args["--from-html"]).read_text(encoding="utf-8") if args.get("--from-html") else fetch(Path(tmp))
    titles = parse_page(text, engine.titles)
    annotate(titles, engine)
    entries, ntitles, verified = counts(titles)
    if state is not None:
        old, since = state["titles"], f"the copy of {state['fetched'][:10]}"
    else:
        old, since = baseline_from_cardpages(copy) or {}, "TL-rulings-2's card pages"
    old_entries = sum(len(r["rulings"]) for r in old.values())
    if entries == 0 or (old_entries and entries < MIN_SHARE * old_entries):
        sys.exit(f"nrdb_rulings: the page holds {entries} rulings, against {old_entries} in {since}. Not writing the copy:"
                 " the page may no longer hold every card's rulings. Ask Nathaniel (TL-rulings-refresh's stop rule).")
    print(f"netrunnerdb.com rulings: {entries} entries on {ntitles} titles, {verified} verified; compared with {since}.")
    report_changes(diff(old, titles), engine)
    report_pin(titles, engine, "--against-pin" in on)
    if "--dry-run" in on:
        print("   --dry-run: the copy is unchanged.")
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
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
