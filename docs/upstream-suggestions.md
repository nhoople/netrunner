# Suggestions for other projects

Problems and ideas our work turned up in projects that are not ours, kept here so Nathaniel can review them and decide which to send. Nothing on this page has been sent. Sessions add rows; they never post to another project (Nathaniel, 2026-12-21 and 2026-12-22).

The Comprehensive Rules (CR) have their own list, because there are many small ones: [cr-suggestions.md](cr-suggestions.md). Its "Most useful to fix" table is the place to start.

## To review

| # | For | Kind | In short | Sure? | Recommended | Decision |
|---|---|---|---|---|---|---|
| [1](#1-rulings-that-rest-on-a-rule-the-cr-removed) | Null Signal's rules team | fix | Verified rulings still say "cannot" because of a rule CR 25.04 removed | Sure for the ones that name the rule; the page marks our inferences | send, with 4 and 7 | to review |
| [2](#2-follow-up-answers-lost-in-the-card-catalog) | netrunner-cards-json | fix | The script that copies rulings keeps only the first answer of each | Sure: read in the script and seen in the data | send first, with 3 | to review |
| [3](#3-the-public-api-serves-rulings-from-2023) | netrunner-cards-json, netrunnerdb-api-server | fix | The v3 API's rulings stopped in 2023 | Sure (counted 2026-12-21) | send first, with 2 | to review |
| [4](#4-old-rule-numbers-in-rulings) | Null Signal's rules team | fix | Rulings on 12 cards point to rule numbers that are gone or now mean something else | Sure | send, with 1 and 7 | to review |
| [5](#5-show-which-rules-a-ruling-rests-on) | Null Signal's rules team, netrunnerdb | idea | Record the CR version and rule numbers with each ruling | An idea; they may already track this | send, as a question with 1, 4 and 7 | to review |
| [6](#6-sabotage-puts-a-known-card-in-archives-faceup) | jinteki.net | fix | A sabotaged card the Runner has seen goes to Archives faceup; the rule says facedown | Sure of the rule; it may be deliberate on their side | hold: may be deliberate | to review |
| [7](#7-an-empty-ruling-on-cold-read) | Null Signal's rules team | fix | Cold Read shows a verified ruling with no text | Sure | send, with 1 and 4 | to review |
| [8](#8-two-net-shields-and-one-damage) | Null Signal's rules team | fix | A new verified ruling says that a second Net Shield cannot prevent more of the same damage; we find no rule for that | Not sure: it is newer than the CR we follow, so the CR may be about to change | send, as a question with 1 and 4: our game follows the ruling | to review |
| [9](#9-eru-ayase-pessoa-and-divide-and-conquer) | Null Signal's rules team | fix | A verified ruling gives Eru Ayase-Pessoa's extra access when Divide and Conquer breaches HQ; the card gives it for R&D only | Sure: read on the printed card | send, with 1 and 4 | to review |
| [10](#10-maxwell-james-in-any-window) | Null Signal's rules team | fix | A ruling lets Maxwell James be used all turn; the card now allows only the next paid ability window | Sure: read on the printed card. The ruling is not verified | send, with 1 and 4 | to review |
| [11](#11-mirror-and-the-last-replacement) | Null Signal's rules team | fix | A ruling on Mirror can be read two ways when two credits were spent before two runs | Sure that it is unclear. Which reading is meant is a question | send, with 1 and 4 | to review |

**Recommended** is what the session that filed it would do. **Decision** is `to review`, `send` (Nathaniel wants it sent), `sent` (with the date and a link), `no` (with why, if he gave a reason) or `fixed` (they fixed it first). Only Nathaniel sets `send` or `no`. The plan status page draws this table and the CR's, so a Decision starts with one of those words.

## The suggestions

Each one was checked on 2026-12-22 against the project's own source or our copy of its data (the rulings page is from 2026-12-20). A quick search of the issues for rulings and sabotage found no earlier report of these, except the one named in number 4. Check again before sending.

### 1. Rulings that rest on a rule the CR removed

- **What is wrong:** CR 24.02 and 25.04 dropped the rule that a card or ability needs to be able to change the game state. Some verified rulings on netrunnerdb.com still answer "cannot" because of it, so a player who looks up the card gets an outdated answer. One more, on Nasir Meidan, predates the bad publicity fund of CR 26.03.
- **Which ones:** the first two rows of [cr-removed-rules.md](cr-removed-rules.md#the-list), with each card and date. That page says which are our inference.
- **What to suggest:** recheck those rulings against CR 26.03.
- **Draft:** "Some verified rulings seem to rest on the rule, removed in CR 25.04, that a card or ability must be able to change the game state. Examples are Helheim Servers with no ice on the server and Liquidation with no rezzed card. Could these be rechecked? I have a list of the cards."

### 2. Follow-up answers lost in the card catalog

- **What is wrong:** many rulings hold several questions and answers. [`src/fetch-rulings.ts`](https://github.com/Null-Signal-Games/netrunner-cards-json/blob/main/src/fetch-rulings.ts) splits the text at each answer and saves only the first two pieces. The second question ends up at the end of the first answer, and everything after it is lost.
- **How we know:** in `v2/rulings/`, 203 of the 886 rulings have an answer that ends in a question mark. SYNC BRE is one: its answer ends by asking about Archives, and the answers about Archives, remote servers and upgrades are missing.
- **What to suggest:** save every question and answer, then run the script again.
- **Draft:** "`fetch-rulings.ts` splits a ruling on each answer but keeps only `q_and_a[0]` and `q_and_a[1]`. Rulings with several questions lose the later answers, and the second question is left at the end of the first answer. 203 of the 886 rulings in `v2/rulings` look affected; `sync_bre.json` is an example."

### 3. The public API serves rulings from 2023

- **What is wrong:** the v3 API loads its rulings from netrunner-cards-json, where they were last fetched on 2023-03-12. It has 886 rulings, 275 of them verified. The website has 1,405, with 1,299 verified. An app that reads the API shows old answers.
- **How we know:** the counts in [data-sources.md](data-sources.md#rulings-two-sources-that-disagree), and the history of `v2/rulings/`, whose later changes only reformat files or fix card ids.
- **What to suggest:** fix number 2 first, then fetch the rulings again on a schedule.
- **Draft:** "The rulings in `v2/rulings`, and so in the v3 API, date from March 2023. The website has over 500 more, and most are now verified. Could the fetch run regularly?"

### 4. Old rule numbers in rulings

- **What is wrong:** the CR has been renumbered since these rulings were written.
  - The number no longer exists in CR 26.03: Lucky Charm and Increased Drop Rates (1.15.10b), Pelangi (2.15.7), The Class Act (5.7.2f), Transport Monopoly (6.9.5e), Ganked! (7.6.1), Keiko and Paladin Poemu (8.3.4 to 8.3.6), Cyberdex Sandbox (10.1.1a).
  - The number is now a different rule: Direct Access and Swift (8.6.4, 8.6.5), Aniccam (8.6.6, 8.6.7). The steps of playing a card are now 8.6.7a to 8.6.7i. Aniccam's ruling is verified and dated 2026-04-10. Increased Drop Rates' 1.15.1a is also a different rule now.
- **How we know:** each rule number in our copy of the rulings page (2026-12-20) was looked up in CR 26.03. The answers may still be right; only the numbers are old.
- **Already raised once:** a [netrunnerdb issue about rulings that use the old timing structure](https://github.com/Null-Signal-Games/netrunnerdb/issues/312) was closed in August 2025. Read it before sending this.
- **What to suggest:** update the numbers, or link to the rule on rules.nullsignal.games by name, since those links do not use the number.
- **Draft:** "Rulings on 12 cards cite rule numbers that CR 26.03 has removed or reused. Aniccam's, for example, cites 8.6.6 and 8.6.7 for steps that are now under 8.6.7. I have the full list."

### 5. Show which rules a ruling rests on

- **The idea:** when a rule changes, nothing shows which rulings depended on it. Numbers 1 and 4 are both results of that.
- **What to suggest,** most useful first, and only for new and rechecked rulings:
  1. Name the CR rules the answer rests on.
  2. Show the CR version it was last checked against, beside the date.
  3. Mark an outdated answer as superseded, so readers see what changed.
- **What we do not know:** whether the rules team already tracks this privately, and how much work their editing tools would need.
- **Draft:** "Would it help to record, with each new or rechecked ruling, the CR version and the rule numbers it rests on? When a rule changes, you could then list the rulings to recheck."

### 6. Sabotage puts a known card in Archives faceup

- **What is wrong:** CR 10.12.2a says that cards trashed by sabotage enter Archives facedown. In jinteki.net, a card the Runner has just accessed on top of R&D goes there faceup, and the log names it.
- **How we know:** their own test, `esa-v-thule-hidden-info-known` in `test/clj/game/core/scenarios_test.clj`, expects it (read at their version of 2026-12-17). We have not played it on the site.
- **Why it may be deliberate:** the Runner already knows the card. It can still matter, because cards that count or use facedown cards in Archives would see a different number.
- **Draft:** "When a card the Runner has already seen is trashed by sabotage, it enters Archives faceup. CR 10.12.2a says sabotaged cards enter facedown. Is this intended?"

### 7. An empty ruling on Cold Read

- **What is wrong:** netrunnerdb.com lists two rulings for Cold Read. The one dated 2023-12-08 is marked verified and has no text.
- **What to suggest:** restore its text or delete it.
- **Draft:** "Cold Read has a verified ruling dated 2023-12-08 with no text."

### 8. Two Net Shields and one damage

- **What is wrong:** a verified ruling on Net Shield (2026-10-21) says that a second copy cannot prevent more of the damage the first copy already worked on. We read CR 9.9.4c, 9.9.5a and 9.9.6b the other way: each copy waits for its own "first time each turn", and the same damage meets both.
- **How we know:** two separate readings of the CR at 26.03 came to the same answer, and neither found a rule that makes one copy use up the other's condition. The ruling is seven months newer than that version. Our game follows the ruling (Nathaniel, 2026-12-23).
- **What to suggest:** name the rule the ruling rests on, or add one.
- **Draft:** "The new ruling on Net Shield says two copies cannot both prevent damage from the same source. Which CR rule stops the second copy? 9.9.5a seems to let each copy meet its own condition."

### 9. Eru Ayase-Pessoa and Divide and Conquer

- **What is wrong:** a verified ruling on Divide and Conquer (2023-10-01) says Eru Ayase-Pessoa gives an additional access when that event breaches HQ. Eru's printed ability names only a breach of R&D during a run on Archives.
- **How we know:** the card's text, and Eru's own ruling (2023-10-09), which asks the same question about R&D. "HQ" may be a slip for "R&D".
- **What to suggest:** change HQ to R&D in the question, or change the answer to no.
- **Draft:** "The Divide and Conquer ruling dated 2023-10-01 says Eru Ayase-Pessoa adds an access when breaching HQ. Eru's text names only R&D. Should the question say R&D, as the ruling on Eru's own page does?"

### 10. Maxwell James in any window

- **What is wrong:** a ruling on Maxwell James (2017-05-02, not verified) allows its ability in any paid ability window of a turn with a successful run on HQ. The current text allows it only during the next paid ability window after such a run ends.
- **How we know:** the card's text in the current catalog.
- **What to suggest:** replace or remove the ruling.
- **Draft:** "The Maxwell James ruling dated 2017-05-02 describes older wording. The current text limits the ability to the next paid ability window after a successful run on HQ ends. Could the ruling be removed or updated?"

### 11. Mirror and the last replacement

- **What is wrong:** a ruling on Mirror (2024-05-17) replaces a recurring credit only if one was spent since the last replacement. If the Runner spends two and then makes two successful runs on R&D, it does not say whether the second run replaces the second credit.
- **How we know:** the ruling as our card data and the site have it. Another ruling of the same day says only that the card never ends up above its number, and both readings respect that.
- **What to suggest:** add a sentence for the case of two spent credits. We play it as replaced.
- **Draft:** "The Mirror ruling dated 2024-05-17 depends on a credit spent since the last replacement. If the Runner spends two recurring credits and then makes two successful runs on R&D, does the second run replace the second credit? Could the ruling say so?"

## Adding one

- Look here and in the project's open and closed issues first (reading is fine).
- Check it in the project's current source, not from memory or from our copy alone. A difference between that project and our engine is often our bug: it goes here only when the CR, the card text or the project's own data settles it against them.
- Give it the next number, a row in the table and a section with what is wrong, how we know, what to suggest and a short draft. Say what is not certain.
- Paraphrase rulings in a few words with their card and date. Never paste netrunnerdb.com's text here.
- This page is public. Keep it polite, and leave out personal details. A security problem in another project does not go here: tell Nathaniel directly.
- A problem in the CR's own text goes in [cr-suggestions.md](cr-suggestions.md). A problem in our own work is a [finding](how-we-work.md).
- Numbers never change, and a row stays when its decision changes.
