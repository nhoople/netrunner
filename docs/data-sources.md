# Where the data comes from

Each kind of data the workspace uses, where its authority is, where our copy is, and how the copy is refreshed. When data looks missing or stale, start here. Versions are in the [README pin table](../README.md), not here.

The main thing to know: **GitHub is not always the newest copy.** Some Null Signal Games data lives in a website's database and reaches GitHub only as an occasional snapshot. Rulings are the clearest case (see below).

## By kind of data

| Data | Authority | Where it is published | Our copy | How our copy is refreshed |
|---|---|---|---|---|
| Comprehensive Rules | The published CR at [rules.nullsignal.games](https://rules.nullsignal.games/) | YAML in [rubenpieters/netrunner-comprehensive-rules](https://github.com/rubenpieters/netrunner-comprehensive-rules), the generator behind the published document. It is not a Null Signal Games repository | `netrunner-comprehensive-rules-data`, ingested at the commit in its `upstream/pin.json`; the engine reads it from `vendor/cr-data` | A new CR release: re-ingest in the CR repo, tag, then bump the engine's CR pin |
| Card text, stats, printings, factions, types and other vocabularies | The printed cards, with errata | `v2/` in [Null-Signal-Games/netrunner-cards-json](https://github.com/Null-Signal-Games/netrunner-cards-json) | `netrunner-cards-data` `data/print/` and the facts in `data/rules/`, read from the catalog commit in `bookkeeping/nsg-catalog-pin.json` | `scripts/nsg_catalog.py check`, then a reviewed pin bump in the cards repo |
| Effect IR (how a card's abilities run) | Ours | Nowhere upstream | `netrunner-cards-data` `data/rules/`, written by hand | Card data slices |
| Formats, card pools, ban lists, balance updates, rotations | Null Signal Games announcements | `v2/formats`, `v2/card_pools`, `v2/restrictions` in netrunner-cards-json | `netrunner-cards-data` `data/formats/` | With the catalog pin, as above |
| Rulings | **netrunnerdb.com's own database**, which the rules team edits through the site | The site's [rulings page](https://netrunnerdb.com/en/rulings). GitHub and the API hold only a 2023 snapshot (next section) | `netrunner-cards-data` `data/rulings/` holds the 2023 snapshot. A local-only copy of the site's page is kept in `../upstream/netrunnerdb-rulings/`, outside every repo | `/sync` step 4 refreshes the local copy when it is over 7 days old; the weekly `rulings-behind.yml` workflow keeps the issue "Rulings behind netrunnerdb.com" open with counts. TL-rulings-3 brings the site's rulings into the cards data |
| Card images | Null Signal Games | `https://card-images.netrunnerdb.com/v2/{size}/{code}.jpg` | Not copied: linked by printing code | Nothing to refresh |
| Deck legality rules | Null Signal Games format pages | `lib/deck_validator.rb` in [netrunnerdb-api-server](https://github.com/Null-Signal-Games/netrunnerdb-api-server) | None yet: the engine does not check decks | Read the reference clone |

## Rulings: two sources that disagree

Counted 2026-12-21:

| Source | Rulings | Verified by the rules team | Last changed |
|---|---|---|---|
| netrunnerdb.com rulings page (the site's database) | 1,405 on 865 titles | 1,299 | Still edited |
| `v2/rulings/` in netrunner-cards-json | 886 on 653 titles | 275 | Snapshot of 2023 |
| NetrunnerDB public API (`api.netrunnerdb.com/api/v3/public/rulings`) | 886 | 275 | Newest entry 2023-02-25 |

The API and the catalog snapshot are the same data: the API server loads its rulings from netrunner-cards-json (`import_rulings` in its `lib/tasks/cards.rake`). Only the site is current. So a ruling missing from our cards data is usually on the site, not lost.

Ruling text belongs to Fantasy Flight Games and Null Signal Games. It enters a repo only through TL-rulings-3's import step into the cards data. Do not paste it into other files, PRs, artifacts or status pages.

## Null Signal Games repositories

[Null-Signal-Games](https://github.com/Null-Signal-Games) has 11 public repositories (checked 2026-12-21). We keep read-only reference clones of the three that hold data or logic we read. Nothing builds or pins against a clone; the cards repo fetches its catalog by commit on its own.

| Repository | What it is | Reference clone | Why |
|---|---|---|---|
| netrunner-cards-json | Card catalog, formats, 2023 rulings snapshot | Yes | Catalog history and text diffs before a catalog bump |
| netrunnerdb-api-server | The NetrunnerDB v3 API | Yes | Deck legality, restriction types, image links |
| netrunnerdb | The netrunnerdb.com website | Yes | How the site stores the rulings it shows |
| nrdbv2 | The next NetrunnerDB front end | No | Reads the API; holds no data of its own |
| cobra | Tournament software | No | Clone it if the product adds tournaments or pairings |
| Artist-Colony-Price-Sheet, common-components, token_display, apisix, nginx-proxy, netrunner-font | Site tooling, servers, a font | No | Nothing the engine, cards or game read |

Other reference clones, not from Null Signal Games: jinteki.net (rules edge cases) and chiriboga (AI ideas only). None of the clones is an authority: the CR at the engine pin and the printed card text win.

## When data seems missing

1. Find the row above and check the **Authority** column, not only GitHub.
2. For rulings, run `node .claude/skills/lookup/lookup.mjs card <title> --rulings`: with the local copy it prints the site's rulings first and marks where the cards pin differs.
3. For card facts, run `nsg_catalog.py check` in the cards repo to see whether the catalog moved past our pin.
4. If the authority itself has no answer, it is a gap in the source: a CR gap goes in [cr-suggestions.md](cr-suggestions.md); a mistake in another project's data goes in [upstream-suggestions.md](upstream-suggestions.md); anything else goes in the current plan's findings.
