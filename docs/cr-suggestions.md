# Suggestions for the Comprehensive Rules

Places where the Comprehensive Rules (CR) could be clearer, noticed while building the engine: a case no rule covers, wording that misleads, a missing or wrong example, a typo, an example that would be easier to follow with a newer card. The CR's source is the public repository [`rubenpieters/netrunner-comprehensive-rules`](https://github.com/rubenpieters/netrunner-comprehensive-rules).

This list is only about the CR's text. An engine that breaks a clear rule is a finding, and goes in the [CR audit findings table](plans/cr-audit-standardization-program/findings.md). One discovery can be both: how we settled an unclear rule is a decision in our plan, and the unclear rule itself is a row here.

## Adding a row

- Search this page for the rule number first. If it is here, add the new card or case to that row.
- Read the rule and its examples at the pin (`node .claude/skills/lookup/lookup.mjs cr <number> --examples`) before saying something is missing. For a `gap`, also look in the [list of removed and reversed rules](cr-removed-rules.md): the rule may have been removed on purpose.
- "Turned up by" names the card, slice or PR where it mattered, so the case can be checked again.
- Paraphrase a ruling in a few words with its card, date and whether the rules team verified it. Never paste netrunnerdb.com's ruling text here.
- Kind is `gap` (no rule covers it), `unclear` (a rule can be read two ways), `example` (missing, wrong or dated) or `typo`.
- Status is `noted`, `send`, `sent`, `fixed` (with the CR version) or `dropped` (with why). A row stays when its status changes.

This list stays here: sessions post nothing to the CR's repository or any other project's (Nathaniel, 2026-12-21). He reviews it and decides what to send (2026-12-22); a row he picks becomes `send`, then `sent` with the date and a link. Suggestions for projects other than the CR are in [upstream-suggestions.md](upstream-suggestions.md). When the CR pin moves to a new version, reread the rule behind each `noted` row and mark what the new version fixed.

## Most useful to fix

| CR | Kind | What is wrong or missing | Suggestion | Turned up by | Status |
|---|---|---|---|---|---|
| 8.6.7, 9.5.2f | gap | No rule says a card cannot be played, or an ability used, when it could not change the game state | None: the CR is as its authors want it | The second reader's four `cr-open` cases; our decision of 2026-11-29 | dropped: CR 25.04 removed this requirement on purpose (its changelog's first entry). The rulings on Divert Power (2022-07-08) and Mitosis (2022-10-22) are older than that |
| 9.9.7b | example | In the example the Runner prevents Net-Ready Eyes' damage and concludes that the Corp cannot use The Cleaners. The Runner suffers that damage from their own card, so The Cleaners never applied (10.4.1 and its Argus Security example) | Use damage the Corp does, such as Angelique Garza Correa in the example under 9.9.7f | Reading the CR's examples, 2026-12-21 | noted |
| 1.13.2c | typo | "at step step 8.5.16a": the word is typed before a reference that already prints it | Drop the typed "step" | Reading the CR, 2026-12-21 | noted |

## Gaps and unclear rules

| CR | Kind | What is wrong or missing | Suggestion | Turned up by | Status |
|---|---|---|---|---|---|
| 1.2.2 | unclear | Does not say how a "cannot trash copies" effect applies to a copy the banned player cannot see, such as a facedown card | Say it, with Perfect Recall as the example | Perfect Recall, TL-rulings-3b (engine #1305), 2026-12-23; we follow its ruling (Nathaniel, 2026-12-23); confirmed by TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 1.5.2a | unclear | Does not say whether the choice of Jinteki Biotech copy is secret. The next rule, for Méliès U, says "secretly" | Say whether the Runner learns which copy was chosen | Jinteki Biotech | noted |
| 1.6.2 | unclear | Does not say how two start-of-game abilities that set the same thing combine, so GRNDL against Valencia Estevez could start with 1 or 2 bad publicity | Add this pair as an example with the total | GRNDL: Power Unleashed, Valencia Estevez | noted |
| 1.8.4b, 3.4.4 | unclear | Inactive cards keep their printed characteristics, and the list ends in "etc" without naming strength. A verified ruling on Parasite (2026-09-18) says that derezzed ice has no strength | Say whether derezzed ice has its printed strength | Parasite, TL-rulings-3, 2026-12-23 | noted |
| 1.10.4b | unclear | Does not say whether credits given "to trash cards" can pay for an ability whose effect trashes a card, or only a trash cost | Say which, with Whizzard and Political Operative as the example | Political Operative, TL-rulings-3, 2026-12-23 | noted |
| 1.10.4b | unclear | Credits on a card are spent "as if" they were in the credit pool. It is not clear whether an ability that asks for credits from outside the pool still counts them | Say that they still come from outside the pool, with Shackleton Grid and Paricia as the example | Shackleton Grid, Paricia, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 1.20.2 | unclear | Covers "+N[mu]" but not an N below 0. 1.1.3 lets a value be negative, so Brain Chip with a negative agenda point total could lower the memory limit | Say whether a negative N counts as 0 | Brain Chip, TL-rulings-3, 2026-12-23 | noted |
| 4.2.3 | gap | Nothing says who chooses the order when several cards go to the top or bottom of a deck at once, or whether the other player sees it | Say it, with Brain Rewiring as the example | Brain Rewiring, TL-rulings-3, 2026-12-23; Daniela Jorge Inácio, Bring Them Home, TL-rulings-3b (engine #1305), 2026-12-23 | noted |
| 6.1.5 | gap | Describes jacking out as ending a run, but not what happens when jacking out is a cost inside another effect and there is no run to end | Say whether the Runner may choose it and whether the cost counts as paid, with Lionsmane as the example | Lionsmane, TL-rulings-3b (engine #1305), 2026-12-23 | noted |
| 6.2.7d | gap | Covers encountered ice that moves to another position, not one swapped to a place outside any server, which leaves the Runner with no position to continue from | Say what happens to the run, with Tāo Salonga and Awakening Center as the example | Tāo Salonga, whose verified ruling (2021-10-11) allows the swap with a rezzed bioroid | noted |
| 6.5.8, 6.9.3e | gap | A bypass aborts the Encounter Ice Phase, so step 6.9.3e is never reached. No step says when a "when this encounter ends" condition is met | Name the point, with Inside Job on Anansi as the example | Anansi, Cloud Eater, TL-rulings-3b (engine #1305), 2026-12-23 | noted |
| 6.5.8a, 6.1.3d | unclear | The Runner "immediately proceeds to pass" bypassed ice, but it is not clear whether the ice counts as passed at the checkpoint that ends the encounter or only after it, which decides which abilities wait together | Say which | Capybara, Haas-Bioroid: Architects of Tomorrow, TL-rulings-3b (engine #1305), 2026-12-23; Sisyphus Protocol, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 6.7.4c | gap | Says when the Runner chooses to replace a breach for "If successful" effects only, not for "Whenever you make a successful run… instead of breaching" | Extend it to both wordings | Record Reconstructor | noted |
| 6.9.2b, 6.9.4e | unclear | Not clear whether an approach window opens at a position whose ice was trashed during the window in 6.9.4e | Say so, with an example | Run timing | noted |
| 7.1.5b | gap | Says the Runner cannot trash a card already in Archives, but nothing says the same for the Corp | Extend it to both players | Ganked! accessed in Archives, TL-rulings-3 (engine #1301), 2026-12-23 | noted |
| 7.1.7 | gap | Says nothing about R&D being shuffled during an access from it | Say which card the Runner accesses next | R&D breaches, TL-rulings-3 (engine #1301), 2026-12-23 | noted |
| 7.1.10 | unclear | Does not say that the other cards stop being candidates once the designated number is reached, as 7.4.4 does for the random access limit | Say it, with Counter Surveillance as the example | Counter Surveillance, TL-rulings-3 (engine #1301), 2026-12-23 | noted |
| 7.3.5b | gap | Covers "access additional cards" but not an ability that makes the Runner access fewer. It does not say whether cards in the root count, how it works on a remote server or Archives, which have no random access limit, or whether a counted card that leaves the server during the breach still counts when another card enters | Say that such an ability takes accesses off the total for the breach, root cards included, as the verified ruling on SYNC BRE (2024-05-03) does | SYNC BRE; TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 7.4.7a | unclear | Does not say when the next card of R&D becomes a candidate: during the access of the one before it, or after | Say which | R&D breaches, TL-rulings-3 (engine #1301), 2026-12-23 | noted |
| 8.5.11b, 1.16.2d, 1.16.5c | unclear | 8.5.11b has the player choose X as the install cost would be paid. When all costs are ignored nothing is paid, and it is not clear whether X is still chosen or is 0 | Say which, with The Wizard's Chest as the example | The Wizard's Chest, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 8.5.13c, 8.8.2 | gap | A player must reveal a facedown card to show that an install is valid, but nothing says so for a swap. The other player cannot check that a facedown bioroid may be swapped to Awakening Center | Extend 8.5.13c to swaps, or say that a swap which cannot be checked is not allowed | Awakening Center, Cordyceps, Tāo Salonga, TL-rulings-3, 2026-12-23 | noted |
| 8.7.2b, 8.7.2d, 8.7.2e | unclear | A search for "1 card" followed by an install names no criteria, so 8.7.2d says the player must find one; but 8.7.2b lets them find only a card they can install, which nobody else can check. The rules do not say whether that limit counts as "specified criteria", which would let the player fail to find under 8.7.2e. Nor do they say whether 8.7.2b applies when the install is optional and the card has a fallback, so that an operation may be found and added to HQ (Off the Books, Mutual Favor) | Say in 8.7.2d or 8.7.2e whether the limit in 8.7.2b counts as criteria, with Eminent Domain as the example | Eminent Domain and Off the Books, FX-search-leaks (engine #1294), 2026-12-22 | noted |
| 8.7.3 | unclear | When a player declines an optional search, does the "Shuffle your deck" that follows it on the card still happen? 8.7.3 covers only the shuffle a search causes | Say so in 8.7.3, with Logos as the example | Logos, FX-search-leaks (engine #1294), 2026-12-22; our engine shuffles, as it does for The Foundry | noted |
| 9.1.8d | unclear | Keeps an ability active on an inactive card when it changes that card's own rez cost. It does not say whether that covers a general discount that happens to include its source | Say which, with Vovô Ozetti as the example | Vovô Ozetti, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 9.1.8e | unclear | Keeps an ability active on an inactive card only for its own advancement requirement. Medical Breakthrough also lowers other copies, and says it works in the Runner's score area but not whether it works in other inactive places | Say whether an ability that lowers every copy counts | Medical Breakthrough | noted |
| 9.5.5, 4.8.5, 4.8.6 | unclear | Hosted cards are set aside when a cost trashes their host. 4.8.6 makes cards set aside by an ability faceup, but does not say whether that covers facedown hosted cards set aside as a cost is paid | Say whether they stay facedown, with Read-Write Share as the example | Read-Write Share, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 9.10.1 | unclear | Does not say whether a lingering "+1 strength for each…" is fixed when it is created or keeps counting. An unverified ruling on Dean Lister (2017-05-02) says it keeps counting | State it, with Dean Lister as the example | Dean Lister | noted |
| 9.12.2b | gap | Does not say whether shuffling 0 chosen cards into a deck still shuffles the deck. The rule on values of 0 covers calculated quantities only, not a choice of "up to 2" cards | Say whether the deck is shuffled, with Spin Doctor as the example | Spin Doctor, Harmony AR Therapy, Moon Pool, TL-rulings-3, 2026-12-23; Gatekeeper with no agenda revealed, TL-rulings-3b (engine #1305), 2026-12-23; Simulation Reset trashing no cards, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 9.12.1e | gap | Breaks a loop of dependent effects only when one source is hosted on another | Say how to order a loop with no hosted objects | Continuous effects | noted |
| 10.1.6b | unclear | Tells the Runner to jack out to end an optional infinite loop during a run, though the Runner cannot jack out in the middle of an encounter | Say how such a loop ends there, with Mycoweb as the example | Mycoweb, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 10.2 | gap | Spectators are never mentioned, so nothing says what they may see | Say it, or say that it is left to the tournament rules | The spectator view | noted |
| 10.3.1 | unclear | Does not say outright that a card lost at a checkpoint is trashed by neither player, which matters to abilities that ask who trashed it | Say so | Read-Write Share, Yakov Erikovich Avdakov, TL-rulings-3c (engine #1307), 2026-12-23 | noted |
| 10.3.1j, 7.4.6a | gap | A card enters the root during a breach and the Runner declares whether to access it. Nothing covers a card that has left again before the checkpoint, or one the Runner is barred from accessing (7.4.2), or what the answer means if that bar later ends | Say that no declaration is made for either card | Flagship and a card entering the root, TL-rulings-3 (engine #1301), 2026-12-23 | noted |
| none | gap | Nothing says how to read "last turn" when that turn never happened, such as on the first turn of the game | Say that the condition is not met | Cards that check the last turn; Shipment from Tennin, TL-rulings-3, 2026-12-23 | noted |

## Examples to add or renew

| CR | Kind | What is wrong or missing | Suggestion | Turned up by | Status |
|---|---|---|---|---|---|
| 1.20.4b, 10.3.1e | example | The Bad Times example covers plain memory only, not memory that is restricted to some programs | Add a Runner who chooses which memory to lose; a verified ruling on Bad Times (2025-01-18) allows it | Bad Times | noted |
| 6.1.4a | example | No example of a run ending during a breach | Jacking out with Karunā's first subroutine while breaching; a verified ruling (2021-10-11) covers it | Karunā | noted |
| 8.1.4a | example | No example of what having no characteristics means in play | A facedown program has no card type, so "choose a program" cannot choose it | Facedown Runner cards | noted |
| 1.2, 1.21, 6.9, 8.1 | example | None of these sections has an example, and our findings cite them more than almost any other | Start with the cases our findings hit most | The CR audit's findings, counted 2026-12-21 | noted |
| 9.2, 10.2 | example | Few examples (1 and 2) for how often our findings cite them | As above | The CR audit's findings, counted 2026-12-21 | noted |
| whole CR | example | Of 230 examples that name a card, 144 use only cards outside the current Standard pool (ban list not considered), so newer players may not know them | When an example is edited for another reason, prefer a card in Standard that shows the same thing | A count against the Vantage Point Standard pool, 2026-12-21 | noted |

## Typos and layout

| CR | Kind | What is wrong or missing | Suggestion | Turned up by | Status |
|---|---|---|---|---|---|
| 9.9.7f | typo | The example has a period inside and after a quotation: "Do 0 meat damage.". | Drop one | Reading the CR, 2026-12-21 | noted |
| 10.2.2a, 10.2.3a | typo | Both start with a lowercase letter ("hidden information is…", "open information is…") | Capitalize them | Reading the CR, 2026-12-21 | noted |
| 1.16.2b | typo | It points to "additional costs (section 1.16.11)", but additional costs are section 1.16.10 | Point to 1.16.10 | TL-survivors-3a (engine #1310), 2026-12-23 | noted |
| 1.16.10a | gap | It does not say whether a player may decline an additional cost worked out as 0. We play it as yes | Say that an additional cost of 0 may be declined, with an example | Utopia Fragment and an agenda with no advancement counters, TL-survivors-3a (engine #1310) | noted |
| 5.1.4, 5.6.1d | gap | No rule says at which step an effect that lasts "until your next turn begins" ends. We read it as 5.6.1d, when the turn formally begins | Say that it ends when the turn formally begins | Dedication Ceremony, TL-survivors-3a (engine #1310) | noted |
| 1.2.4 | gap | No rule says whether a player told to choose "up to X" or "any number" may choose 0 | Add a rule that 0 may be chosen, with an example | Ramujan-reliant 550 BMI and Brain Rewiring, TL-survivors-3a (engine #1310) | noted |
