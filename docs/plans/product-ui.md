# Product UI

*Drafted 2026-11-13 from a played test match on the local table and a read of both front ends in `netrunner-game`. Current versions are in the [pin table](../../README.md).*

## Where it stands

**Status:** paused. Updated 2026-12-26.

U0 (game #302) and the automatic-passing leak fix (engine #934, game #304) are done, and the plan was grilled on 2026-11-23. It waits for the [repository layout plan](done/repo-layout.md) and then the whole [CR audit program](cr-audit-standardization-program.md). U1, play from the board, is next when they are done. It starts by playing clickable layout prototypes before the layout is fixed (see [Not yet decided](#not-yet-decided)), and has a head start from the [preliminary design work](#preliminary-design-work). Sound came back into the plan on 2026-12-07 as slice U8, after U7. Themes, the phone layout, card styles, and side panels were settled from 2026-12-23 to 2026-12-26 (see [Decisions](#decisions-for-a-human)).

## Waiting on you

Nothing.

## Preliminary design work

Much of the look and layout was worked out ahead of this plan, from 2026-12-23 to 2026-12-26, in still pictures and clickable mocks. None of it is game code, and no slice is done because of it. Three guides hold the results:

| Guide | What it covers | Mostly used by |
|---|---|---|
| [Board layout](../board-layout.md) | where things sit on a computer and a phone, the side panels, the hand, card sizes, and a list of the views not drawn yet | U1, U4 |
| [Card standard](../card-standard.md) | what our own digital cards show and where, lettering, frames, and counters | U1, U4, U7 |
| [Faction art guide](../art-direction.md) | each faction's look, the backgrounds and card backs, effects during a run, and how to make the pictures | U3, U7 |

- **Read them before U1's prototypes**, so that the prototypes start from the mocks and test what is still open.
- **Each guide says how settled each part is.** What Nathaniel has decided is in [Decisions](#decisions-for-a-human). Anything marked proposed or tried is a starting point. A mock is not a decision: where one shows something that is not written down here or in a guide, ask first.
- **The finished mocks** are on a private canvas. Ask Nathaniel for the link. The [design canvas](../design-canvas.md) page says what is on it, and what to update when a change is approved.
- **The working files** are in Nathaniel's `art-preview` folder, on his computer and not in any repository. It holds the rendered faction backgrounds and their 3D scene files, the card backs, the digital card faces and frames, the side panels, and a copy of the table mocks for each seat, on desktop and phone. Its `README.txt` files say what each part is.
- **Most pictures on the mock cards are placeholders.** Twelve cards have finished ones.

## Why

The product client at `/play/` speaks the match protocol, and that is all Product Phase 5 asked of it. It is not yet a screen someone can play Netrunner on. No other plan covers it: the [CR audit program](cr-audit-standardization-program.md) is engine work, and [`discord-activity.md`](discord-activity.md) designs hosting, accounts, decks, and formats, and says only that the Activity serves "the Solid board".

This plan makes `/play/` playable for two people on the Learn to play decks. It writes only `netrunner-game`. It runs after the repository layout plan and the whole CR audit program, and before the Discord Activity (see [Decisions](#decisions-for-a-human)).

## Reference model

The board should play the way Magic: The Gathering Arena plays. This plan takes Arena's interaction model, which is common to digital card games. It does not copy Arena's visual design: no Arena art, card frames, fonts, effects, sounds, or exact layout. The board gets its own Netrunner look. Where Arena has no pattern (servers, ice), the board follows Netrunner's own table conventions, and takes nothing from jinteki.net's look. The board layout itself is [not yet decided](#not-yet-decided); the rows below that place cards on the screen describe the leading choice.

| Arena pattern | Netrunner version |
|---|---|
| You at the bottom, opponent at the top | Each seat sees its own side at the bottom. The Runner sees the rig near and the servers far. The Corp sees its servers near. Today the Corp is always at the top |
| Hand fanned along the bottom; hover enlarges; playable cards glow | The grip or HQ as whole cards, opened over the board [from a button](#decisions-for-a-human) instead of always in view. A card with a legal action glows. Hover or long-press zooms |
| Click or drag a card to play it; legal targets light up | Click a card, then a lit server or card. Drag does the same. An install is the card, then the server |
| One context button at the bottom right, and a key that presses it | One primary button whose label is the step's default: Pass, Continue the run, End turn, Keep hand. The space bar presses it |
| Automatic passing when you have no play; stops you set per phase; a mode that holds priority | The host already skips a window with nothing but Pass. Add per-seat stops on the turn and run tracks, a "pass until something happens" action, and a hold-priority toggle |
| Phase track | A turn track (draw, clicks as pips, discard) and, during a run, a run track (approach, encounter, movement, breach) |
| The stack shown as cards at the side | Pending abilities and the open choice as a column of source cards, newest on top. Simultaneous triggers are ordered there |
| Combat: attackers, blockers, damage assignment | The run. The attacked server's ice column comes forward, the Runner's position is marked, and the encounter pairs breaker actions with subroutines |
| Opponent's hand as card backs; library and graveyard as piles you can open | The opposing hand as a fan of backs with a count. R&D, the stack, Archives, and the heap as piles. Opening a pile shows what that seat may see (CR 1.21, CR 10.2.2a) |
| Player portrait with life total | The side panel: the identity's picture and name, with credits, clicks, tags, and agenda points |
| Cards move between zones | Short transitions between zones, so a draw, install, trash, or access is seen and not only logged |
| Turn timer | Not in this plan |

## What exists

| Front end | Where | Size | Role |
|---|---|---|---|
| Verification table | `public/table.html`, served at `/` | 1,254 lines, plain JavaScript | Test harness. Shows every zone, CR citation links on each play, each visible card's Effect IR, and timing readouts. Stays as it is |
| Product client | `client/src/` (SolidJS, Vite), served at `/play/` | About 700 lines plus 242 of CSS; one commit | A board and a side panel. This plan's subject |

## What a test match showed

One Learn to play match, both seats, through the Corp's first turn and a Runner run on HQ.

| # | Finding | Detail |
|---|---|---|
| 1 | Every action is a button in one flat list | The Corp's first action offered 14 buttons. Installing is one button per card per server ("Install Whitespace protecting R&D"). No card or server on the board can be clicked |
| 2 | The list pushes the hand off the screen | At 1280×800 the hand sits below the fold once there are more than a few legal plays |
| 3 | The hand is title tiles | No image, cost, or text in hand. Installed cards do load images |
| 4 | Priority windows stop the game constantly | The host already resolves a window whose actor has nothing but Pass. With one unrezzed asset installed, the Corp still had to press Pass at every window: after each action, at discard, and three times before the Runner's first click |
| 5 | Waiting is nearly invisible | The seat without priority sees an empty play list. The only cue is one small line, "Corp has priority" |
| 6 | Steps with nothing to decide still ask | "Discard to hand size" appeared with four cards in HQ |
| 7 | A run has no shape | It is one text line ("Run on HQ · movement") and a tinted server. At movement the Runner is offered "Pass", "Jack out", and "Continue the run" as three equal buttons |
| 8 | An access leaves no trace | The accessed card was shown and gone in the same update. Only the log recorded that an access happened |
| 9 | Hidden cards are blank boxes | Unrezzed ice reads "Ice" and a facedown card reads "Card". No card back, no rezzed or unrezzed state beyond a border |
| 10 | Zones are missing | The board model carries score areas, set-aside cards, and removed-from-game cards. The table component draws none of them. Counters and advancement are not on the board |
| 11 | Card text is the host's paraphrase | The glossary builds text from engine fields. The printed text is in `data/print/printed/` in the cards data and is not sent |
| 12 | Narrow screens overflow | At 375 px wide the stat rows and server row run off the right edge |
| 13 | Rule step ids are shown raw | The header reads "Rules 11.3_1_f_ii — If yes, the Runner takes an action." That suits the test table, not a player |

## Principles

- **The client draws the seat snapshot and nothing else.** It never reads a deck list or another seat's data. Hidden information stays hidden (CR 10.2.2a, CR 1.21).
- **Every action still goes through the host.** A click builds one of the legal intents the snapshot offered. The client never invents an intent.
- **A new wire field is a visibility change.** It goes through the host's seat filter with a CR citation, and the visibility fuzz (audit tool 1.7) covers it.
- **A spectator's view may lag.** The roadmap gives product spectators a delayed feed. The board draws whatever snapshot it is sent and does not assume it is live.
- **The verification table is not the product.** It keeps its raw view. Nothing here changes it.
- **Printed text wins (CR 1.2.1).** A card a seat may see shows its printed text.
- **One layout, drawn from one board model.** The layout reads only the board model (see [Shared pieces](#shared-pieces)), so a second layout could be added later without touching game logic. Which layout, and whether it stays flat, is [not yet decided](#not-yet-decided). The first client's angled felt (`rotateX`) shrank the far side and made cards harder to read, so it was removed.
- **Landscape, desktop to phone.** Phones and tablets are locked to landscape in the Activity settings. Desktop is not locked; the one layout scales with the window, down to a phone held sideways, which shows one side of the table at a time (see [Decisions](#decisions-for-a-human)). Every slice works on desktop and on a sideways phone.
- **Arena's play, our look.** The interaction model follows the [reference model](#reference-model). The palette, card backs, panels, motion, and sound are the project's own.

## Technology

*Added 2026-11-15.* The client keeps its current stack: SolidJS, Vite, and TypeScript. The board is mostly text and layout (printed text, prompts, the log, a frame that runs from phone width to desktop), and the DOM handles that better than a canvas. Solid's small bundle suits the Discord Activity's mobile webview.

| Need | Choice | Slice |
|---|---|---|
| Snapshot state | `createStore` plus `reconcile`, keyed by card id, in place of the one snapshot signal in `app.tsx`. A card that changes zones keeps its object and its DOM node, which the motion in U6 needs | U1 |
| Click and drag to play | Native Pointer Events, which treat mouse and touch alike. A drop only picks one of the legal intents already lit. Use `@thisbeyond/solid-dnd` only if this turns out too thin | U1 |
| The other player's fanned hand, glow, card backs | CSS transforms and custom properties. A card's place in the fan is computed from its index and set as a CSS variable | U1, U4 |
| Cards moving between zones | The View Transitions API, with a `view-transition-name` from each card id. Spike it first in Discord's mobile webview; if it falls short, use [Motion](https://motion.dev) or FLIP by hand | U6 |
| Sound effects | The Web Audio API, with no library. One `AudioContext`; each sound is decoded once into a buffer and played by board event. The context resumes on the seat's first tap or key, as browsers (Discord's webview included) allow no sound before that. Spike it in Discord's mobile webview first, as for motion | U8 |
| Styling | Plain CSS. Design tokens (palette, spacing, radii, motion timing) are custom properties on `:root`. `@layer` sets the order, container queries fit the Activity frame, and card states are `data-*` attributes (`data-state="playable"`). Split into one file per component, or CSS Modules, if it grows | All; tokens settle in U7 |

Not adopted:

- **Tailwind.** The board's dynamic values (fan positions, transition names, drag offsets) end up in CSS variables either way, and card states read better as named selectors than as long class strings. It can still be added later for panels and prompts without changing the tokens.
- **A canvas or WebGL renderer** (PixiJS, Phaser). It would mean rebuilding text layout, hit-testing, accessibility, and responsive layout. Consider it only if U7's visual pass needs effects the DOM can't do, and then as a layer under the DOM interface.
- **Another framework** (React with Framer Motion, Svelte), or a game framework that owns state and rules (boardgame.io). The engine and host already own both.

## Shared pieces

*Added 2026-11-23.* Each piece is built once, by the first slice that needs it, and later slices call it instead of writing their own. A slice that needs a piece not built yet builds it here, not as a local copy.

| Piece | What it is | Used by |
|---|---|---|
| Board model | One function turns the seat snapshot into the board's data, keyed by card id (`createStore` plus `reconcile`, see [Technology](#technology)). The layout reads only this, never the snapshot, which keeps a second layout possible | All; built in U1 |
| Card view | One component draws a card everywhere: hand, board, piles, zoom, the pending column. Its states (playable, target, chosen, facedown, rezzed, accessed) are `data-*` attributes, and the card back lives here. It also decides which way the card is turned, and draws either kind of card face: the card image or our own [digital face](#decisions-for-a-human) | U1, U3, U4, U5 |
| Targeting | One rule for what lights up, from the `anchor` and `group` on each legal entry (U0), and one pick flow: the card, then the target | U1, U3, U5 |
| Pile view | One pile that opens to show only what that seat may see (CR 1.21, CR 10.2.2a): R&D, the stack, Archives with its facedown count, the heap, score areas, set-aside, removed from game | U3 (access), U4, U5 |
| Main button | The step's default action, the "Waiting for Corp" or "Waiting for Runner" state, and the space bar, in one place | U2, U3, U5 |
| Step names | One table that turns rule step ids into plain words | U2, U3, U6 |
| Card text | Printed text fetched once per card by its code and cached in the client | U4, U5, U6 |
| Design tokens | Palette, spacing, radii, and motion timing as custom properties on `:root`. The faction colours are one set per side, chosen by that side's identity | All; settled in U7 |

## Slices

Sizes: **S** ≈ half a session, **M** ≈ one session, **L** ≈ two or three. Each slice ends with the game suite passing and a played match on the Learn to play decks.

| # | Slice | Status | PR | Size | What it delivers | Closes findings |
|---|---|---|---|---|---|---|
| U0 | **Wire inventory and anchors** | done | game #302 | S | List every intent type the engine can offer and what it points at (a card, a server, a subroutine, a choice option, nothing). The host adds to each legal entry an `anchor` (card id, server id, or none) and a `group` (basic action, install, play, run, ability, window, choice). The client stops reading engine intent fields directly. One legal entry per step is marked as the default, which is what the primary button does. Also list what the snapshot lacks for the later slices: counters, advancement, hosted cards, facedown Archives count, encounter position | Groundwork for 1, 7, 10 |
| AP | **Automatic-passing leak fix** | done | engine #934, game #304 | S | The host passes a window only on open information, and the engine no longer skips the second seat's priority based on hidden cards. See [Decisions](#decisions-for-a-human) | 4 |
| U1 | **Play from the board** | next |  | L | Starts with clickable layout prototypes, played in the browser pane, that settle the layout under [Not yet decided](#not-yet-decided). The prototypes include a crowded late-game board, on desktop and on a sideways phone, and show it with card images and with our own digital card faces, to check that both work and to choose which one a new player starts with. Each seat sees its own side at the bottom; a phone shows one side at a time, with a toggle (see [Decisions](#decisions-for-a-human)). The hand opens over the board from a button that shows how many cards are in it (see [Decisions](#decisions-for-a-human)). A card with a legal action glows, and hover or long-press zooms it. Click or drag a card to act; legal servers and cards light up as targets. Install is the card, then the server. Basic actions (gain a credit, draw, purge) sit in one fixed bar. The flat "Legal plays" list leaves the default view and stays behind a debug toggle | 1, 2, 3 |
| U2 | **Priority, passing, and waiting** | to do |  | M | One primary button at the bottom right carries the step's default (Pass, Continue the run, End turn, Keep hand), and the space bar presses it. While the other seat decides, the button reads "Waiting for Corp" or "Waiting for Runner". A turn track shows draw, clicks as pips, and discard. Each seat sets stops on the track; without a stop, a window where that seat's only plays are ones it has chosen to skip passes by itself. "Pass until something happens" and a hold-priority toggle sit beside the button. The host resolves a step that has nothing to decide. Steps are named in plain words | 4, 5, 6, 13 |
| U3 | **Run flow** | to do |  | L | A run takes the focus the way combat does. The attacked server's ice column comes forward, a run track shows approach, encounter, movement, and breach, and the Runner's position is marked on the ice. The encounter view lists the ice's subroutines and the Runner's breaker actions against them, with each strength shown as [Decisions](#decisions-for-a-human) says. Jack out and continue are the two choices at movement. The Corp's rez decision on approach is a prompt on that ice. An access holds the card on screen until the Runner acknowledges it, with trash and steal as its actions | 7, 8 |
| U4 | **Every zone, and card detail** | to do |  | M | Side panels with each player's identity and the numbers that change (see [Decisions](#decisions-for-a-human)). The opposing hand as a fan of backs with a count. R&D, the stack, Archives, and the heap as piles that open to show what that seat may see, with a facedown count for Archives. Score areas, set-aside and removed-from-game cards, hosted cards on their host, counters and advancement on cards. Counters, changed numbers, and the breakdown of a changed number follow [Decisions](#decisions-for-a-human). Card backs for hidden cards. A zoom view with the printed text, which the client fetches once per card and caches instead of receiving it in every update. A spectator layout: the Corp at the top, the Runner at the bottom, both hands shown only as counts in the side panels (CR 4.3.4, 10.2.2a), and no primary button, stops, or targets. The run view, pending column, log, and motion show for a spectator as they do for a player | 9, 10, 11 |
| U5 | **Choices and targets** | to do |  | M | Pending abilities and the open choice sit in a column of source cards at the side, newest on top, and simultaneous triggers are ordered there. A trace, a cost choice, and a "choose a card" each get a prompt that names the source card. Legal targets light up on the board and are chosen by clicking them | Rest of 1 |
| U6 | **Log and motion** | to do |  | M | A log in plain sentences, in a side drawer that can be closed, naming only cards that seat may see. Cards move between zones with short transitions, so a draw, install, trash, or access is seen. The last change on the board is marked | 8, 13 |
| U7 | **Fit the frame, and our look** | to do |  | M | The final fit from a sideways phone frame to a desktop one without scrolling, with touch-sized targets; every earlier slice already works at both sizes. This is the layout the Discord Activity frame will use. The project's own visual pass lands here: palette, card backs, panel style, and the faction themes: each side's colours and background follow its identity's faction (see [Decisions](#decisions-for-a-human)). A menu holds an "About and licences" panel. The Discord SDK itself stays in Phase 6 | 12 |
| U8 | **Sound** | to do |  | M | Short sounds for the events U6 animates: draw, install, rez, play, run start, ice encountered, access, score, steal, trash, damage, and the turn passing. A sound plays only for an event that seat may see, and never tells two hidden things apart: a facedown install sounds the same whatever the card is (CR 10.2.2a). A spectator hears what its view shows. Volume and mute in one control, kept per device. Sound is never the only cue: each event is also seen on the board or in the log (WCAG 1.3.3). Our own sounds, not Arena's | None; new |

Order: U0 → AP → U1 → U2 → U3 → U4 → U5 → U6 → U7 → U8. U1 starts after the repository layout plan and the CR audit program are done. U1 and U2 together are the first point at which a turn is playable without the list. U4 can move ahead of U3 if a played match shows missing zones hurt more than the run view.

## Findings

| Finding | Source | Method | Status |
|---|---|---|---|
| axe-core reports `scrollable-region-focusable` (serious) on `.servers` at phone width: the server row scrolls but cannot take keyboard focus. It was there before the layout move, which changed no client code | layout G1 (game #343, `play-check`) | check | open |
| ~~`tests/client/board.test.ts` was never typechecked (the client tsconfig excluded it and the root one covered only `src/`). It has 3 type errors; the root tsconfig still excludes `tests/client`, with a comment~~ Fixed in game #344: `tests/client/` has its own tsconfig on the client's settings, `npm run typecheck:client` checks it in CI, and the 3 errors are fixed | layout G1 (game #341) | unknown | fixed |
| Two game files are still never typechecked: `scripts/visibility-fuzz.ts` (no tsconfig includes `scripts/`) and `client/vite.config.ts` (the client tsconfig includes only `client/src`). Game #344 covered the rest of `tests/client/`, including `lint.test.ts` | Typecheck coverage comparison (2026-11-27) | unknown | open |
| The Runner's log reads "Choose a hidden card" when the Corp picks a server with its count hidden: `hiddenChoiceLabel` (`src/match/match.ts`) labels every count-hidden choice as a card pick. Nothing leaks; the wording is off. FX-hidden-picks (engine #1153, #1155) adds Accelerated Beta Test, Worlds Plaza and the trash pick to it | CR audit 5d (game #384, engine #1150) | unknown | open |
| Hiding a choice's shape makes the Corp confirm its only option: a hidden card with one destination, an install with nothing to pick, a non-ice card in Accelerated Beta Test, and the trash pick's must cards. Make these quicker to answer in the client without changing what the Runner sees | CR audit FX-hidden-picks (engine #1153, game #385) | unknown | open |
| The trash pick's primary button falls back to the first option | CR audit FX-hidden-picks (game #385) | unknown | open |
| The Corp's own label for the single trash-first offer now reads "…, trashing cards there first", no longer "…, trashing the card it replaces", for a hidden asset going over an asset. Only the Corp sees it | CR audit FX-install-trash (engine #1156, game #386) | unknown | open |
| The Runner's Shard question at a successful central run names its stand-in when no Shard is in the grip ("Jailbreak: Breach R&D"). It is the Runner's own card, so nothing leaks, but "Breach R&D" alone would read better | CR audit 6c (engine #1162, game #387) | unknown | open |
| The game log has no line for an ice encounter, its subroutines, or the damage they do: in the area 14 hand check Tithe and Karunā took 3 cards from the grip with nothing logged, so a seat sees cards vanish. U6's log should name each encounter and each subroutine that resolves | Area 14 hand check (2026-12-05) | by hand | open |
| The side panel's "Accessing" section keeps the last accessed card after the access and the run have ended, until the next action; it reads as if the access were still going on | Area 14 hand check (2026-12-05) | by hand | open |
| The spectator gets no `pendingTrashPrevent` (the trash-interrupt window, CR 10.2.3a): `spectatorView` lists its fields by name, and the client draws the window for no seat yet. Add it to `spectatorView` when the client draws the window; seat-view-checker: not a hide today | CR audit 6d (game #388) | unknown | open |
| A spectator reads "Runner: Choose" after a choice it was not shown when the answer revealed something (`notForSpectators` is dropped when `shown`). The reveal is open; smallest fix: keep only the reveal in the public summary when the spectator was not asked | CR audit TL-leftovers-2 (game #389) | unknown | open |
| No game test plays a rez offer that holds only its decline (seat-view-checker found no host path that answers a choice for a seat, so the offers wait for the Corp either way); add one with the next table slice | CR audit 7b (game #390) | unknown | open |
| No game test plays one of the seven new hidden rez offers (False Echo and the rest) and checks the Runner's log line | CR audit 7c (game #391) | unknown | open |
| A rez offer's public log line reuses "Choose a hidden card", written for deck searches, which reads oddly for a rez | CR audit 7c (game #391) | unknown | open |
| `spectatorView` leaves out `PublicView.pendingSubroutineBreak`; optional, since the spectator gets the priority holder from `timing` and the break from the log | CR audit 7c (game #391) | unknown | open |
| The client leaves out facedown Runner cards (for the Corp and spectators) and every hosted card (`installedOf` in `client/src/board.ts`; `hostedCards` is never read), so a rez offer for a hosted ice points at a card with no slot (U4, hosted cards on their host) | CR audit 7c (game #392) | unknown | open |
| No game test checks a seat's snapshot after a derez (no title, code, image or glossary entry for the Runner and spectators) | CR audit 7c (game #392) | unknown | open |
| U4's zoom view: key any printed-text cache by printing code and read only what the snapshot's glossary holds, so a derez does not keep a title | CR audit 7c (game #392) | unknown | open |
| A spectator sees "Hidden" for the breach's pre-access options and the 10.3.1j declaration, though their labels name no hidden card (`publicPendingChoice`) | CR audit 8c (engine #1178) | unknown | open |
| The visibility fuzz allows the Runner a card title because an `access_card` intent named it, not because an access happened; build that allowance from the step's events | CR audit 8c (game #393) | unknown | open |
| The table does not draw set-aside cards (`client/src/table.tsx` never reads `setAside`), so on `/play/` no seat sees which cards Skorpios Defense Systems sets aside while the Corp chooses. U4 draws the set-aside zone | CR audit 9 (game #395) | unknown | open |
| A stale error banner can stay on `/play/`: since the host stopped sending a client a snapshot identical to its last one, an accepted action that leaves the actor's snapshot unchanged sends nothing, and the banner clears only when a snapshot arrives. Not a visibility issue | CR audit FX-access-leak (game #411) | unknown | open |

## Decisions for a human

- **Automatic passing can leak information.** *Decided 2026-11-15.* `cr-checker` found that the CR allows automatic passing when Pass is a seat's only option (CR 9.2.7f), and allows stops, "pass until something happens", and a hold-priority toggle that a seat sets for itself (CR 9.2.4b, 9.2.4c). It does not allow the host's current test. `settleEmptyWindows` treats a window as empty from the engine's legal plays, and some of those depend on facedown cards: approach-ice `rez_ice` and `rez_asset` are offered only when affordable, and scoring is offered only for an agenda that can be scored. So whether the game pauses tells the Runner a rez cost, a card type, or a scorable agenda (CR 10.2.2a, 10.2.2b). *Fixed 2026-11-16:* engine `v1.147.261` (nhoople/netrunner-engine#934) no longer skips the second seat's priority based on hidden cards, and the host passes a window only on open information (nhoople/netrunner-game#304). The fix ran as its own session right after U0 and before U1: judge "nothing to decide" only from what the opponent can see, with a test for each of the three tells. U2 then builds on that, and must:
  - never auto-pass in an action window (CR 9.2.6b), or spend clicks or end the turn with clicks left;
  - never auto-pass with pending mandatory abilities, and not drop optional ones unless the seat asked (CR 9.2.8e, 9.2.9f);
  - never pay a 0 cost automatically (CR 1.16.1d);
  - send every automatic pass through the engine's `pass_window`, so the checkpoint runs (CR 9.2.4e, 10.3.3);
  - keep each seat's stops and toggles private to that seat.
- **Order of plans.** *Decided 2026-11-23.* The [repository layout plan](done/repo-layout.md) runs in full, through slice X, so U1 is written into the game's new folders and never moved. Then the whole [CR audit program](cr-audit-standardization-program.md), through "Phase 6 start". Then this plan, from U1. Then the [Discord Activity](discord-activity.md), which serves this board and is grilled when it starts. One plan at a time, so there is no longer a "working beside the audit" arrangement.
- **Interaction model.** *Decided 2026-11-23.* Keep Arena's (see [Reference model](#reference-model)). Marvel Snap and Hearthstone have too few response windows for Netrunner, and jinteki.net is dense, desktop-first, and asks most questions as text prompts. Netrunner's own table conventions fill the gaps Arena leaves.
- **One layout.** *Decided 2026-11-23.* Each extra layout would have to be built, screenshotted, and played in every slice. The board model keeps a second layout cheap to add later; choosing a layout is out of scope until after Done.
- **Orientation.** *Decided 2026-11-23.* Phones and tablets are locked to landscape in the Activity's settings; a portrait layout would be a second layout. Desktop is not locked. Every slice works on desktop and on a sideways phone from U1 on, rather than being fitted to phones at the end; U7 keeps the visual polish and final fitting.
- **The phone shows one side at a time.** *Decided 2026-12-23, from a mock of a late-game board.* On a sideways phone the board shows either the Corp's servers or the Runner's side, never both, for the whole game and not only when the board is crowded, so buttons and cards keep their places. A toggle switches between them. With both sides on screen, a late-game rig had no room for card names, the stack, the heap, or the score areas.
  - These stay in place on both sides: both player panels, the tab that opens the player's own hand, the current step, and its buttons. *Changed 2026-12-25:* the hand was a low row of card tops; see the next decision.
  - Each half of the toggle says what is happening on its side, such as a run there or a card that can be used now. It says only what that seat may see (CR 10.2.2a).
  - The board switches by itself only when the player's own action needs a target on the other side. It never switches because of the opponent, since the screen could move just as the player taps.
  - This is the one layout with half of it on screen, drawn from the same board model, not a second layout. Desktop always shows both sides.
- **Printed text.** *Decided 2026-11-23.* Fetched once per card by its code and cached, in U4. U0 measured it at about 9% of each seat update, repeated for every copy. It reveals nothing new, because a seat only asks for cards it has already been shown (CR 10.2.2a).
- **Design plugins.** *Decided 2026-11-23; accessibility changed 2026-11-27.* frontend-design sets visual direction while each slice builds. UI Design Review reviews each slice's `play-check` screenshots before its PR, and the slice fixes what it ranks highest. Accessibility is checked by axe-core, the open-source engine behind the Axe plugin, which `play-check` runs on every seat's page at every screenshot (WCAG 2.2 A and AA, including target size). It needs no account; the Axe plugin needs a Deque account, which the project does not have. axe-core does not judge keyboard play, so U1 and U2 add keyboard browser tests. Design is used only for wording (plain step names in U2, log sentences in U6) and for design tokens in U7.
- **Card images.** *This is how cards are shown today, and it stays as one of the two [card styles](#decisions-for-a-human) a player can choose.* The host sends each visible card's link on Null Signal Games' image host (`card-images.netrunnerdb.com`), and clients load and cache the image from there. The game does not store or serve image files. A link names the card, so it is sent only where the title is (CR 10.2.2a).
- **Faction themes.** *Decided 2026-12-23, from a mock.* In U7, each side's colours and background follow the faction of its identity, so a match looks like its matchup. The Corp's background is a skyline and the Runner's is the ground under the rig, both our own drawings. Neutral is grey on both sides, so colour always means a faction. A theme shows only the identity's faction, which both players can see, and a facedown card's back takes its owner's theme, never the card's own faction (CR 10.2.2a). Colour is never the only cue, and every theme meets the same contrast checks. The player does not pick a theme.
- **Null Signal Games' symbols and logos.** *Decided 2026-12-23.* The board may use Null Signal's game symbols and faction logos (CC BY-ND 4.0) in its panels, buttons, and labels, on the same screen as card images from either publisher. Their [terms](https://nullsignal.games/about/nsg-visual-assets/) bar using the symbols "in combination" with card art and do not define it. Nathaniel reads that as making one piece out of both, or making custom cards. So: never draw a symbol or logo over card art, never build a card back from them, never redraw them (recolouring is fine), and credit them in About. *Changed 2026-12-24:* this also barred building a card face from them; our own digital card faces may now use them (next entry). jinteki.net does the same: symbols in its player panels beside card images from both publishers. That is precedent, not permission, and Null Signal has not been asked. If they object, the symbols are swapped for our own.
- **Each player chooses a card style.** *Decided 2026-12-25, from a comparison of five real cards.* A setting offers the original card images or our own digital card faces, and the board plays the same with either.
  - It changes only that player's own screen. The other player is not told, and it changes nothing about what a seat may see (CR 10.2.2a).
  - Digital faces are offered once [their pictures](#not-yet-decided) are settled. Until then every player sees card images.
  - Which style a new player starts with is [not yet decided](#not-yet-decided).
- **Digital card faces.** *Decided 2026-12-24, from a mock.* The [card standard](../card-standard.md) gathers this and the other card decisions, with proposed lettering and colours. We may draw our own digital version of each real card, using Null Signal's game symbols and faction logos, as an option beside today's card images. The rules for a digital face:
  - It is a real card with its printed text (CR 1.2.1), never a card we made up.
  - The frame and the picture are our own. It never uses a publisher's card art, frame, card back, or company logo, so a symbol never sits on card art.
  - It follows the CR's description of where things go on a card (CR section 2), close to the originals, in one standard layout. The [card standard](../card-standard.md#where-things-go) lists the known differences.
  - It has two faces. *Decided 2026-12-26, from a sheet of one real card of every type.* The full face is for cards in hand, open piles, and any card being read, played, accessed, or encountered. The board face, with no rules text, is for installed cards and score areas. Identities are in the [side panels](../board-layout.md#the-side-panels). The card standard says [what each shows, and where](../card-standard.md#what-each-card-shows-and-where).
  - Its picture and text box are the same size on every full card, except that identities share one bigger picture. *Decided 2026-12-26, from a sheet with an ordinary card and an identity for each faction.* The card standard has [the sizes](../card-standard.md#picture-and-text-box).
  - Each faction has its own drawn frame. *Decided 2026-12-26, from the same sheet.* The art guide says [what each is made of](../art-direction.md#card-frames).
  - Rezzed ice on the board shows how many subroutines it has now.
  - The rest of the symbols decision above still holds: official symbols, not redrawn, and credited in About. Null Signal has still not been asked. If they object, the symbols are swapped for our own.
- **Fonts.** *Decided 2026-12-25, from a comparison on the mock tables.* IBM Plex Sans Condensed on our own digital cards, and Chakra Petch for the panels, buttons, and labels. Both are under the SIL Open Font License and are credited in About. The [card standard](../card-standard.md#lettering) says why.
- **Counters and changed numbers on cards.** *Decided 2026-12-24, from a mock.* U4 draws these on the board. U3 uses the same badge for strengths during an encounter.
  - **Counters sit just outside the card's right edge, starting at the top.** The place is the same on every card, upright or sideways, so they never cover the card. Each kind (CR 1.9.5) has its own symbol and a count. Server columns get wider to make room. *Exception, decided 2026-12-25:* where space is tight, as on a sideways phone, counters on cards in a server sit under the card instead, which leaves room for bigger cards.
  - **A number shows its current value only.** When that differs from the printed value, the badge changes colour and an up or down arrow sits just to the right of the number. The printed value is not shown beside it or crossed out, which was hard to read. This covers strength, install cost, rez cost, advancement requirement, and trash cost. The arrow means colour is never the only cue.
  - **Pointing at a changed number, or tapping the card on a phone, shows the breakdown:** the printed value, then each change with its source and how long it lasts, then the current value. It also opens from the keyboard, and Esc closes it. A cost lists what raises it before what lowers it (CR 1.16.2a).
  - **A facedown card gives nothing away.** Only the player who controls it sees its numbers, arrows, and breakdown (CR 4.6.3, 10.2.2a). The other player sees the card back and any counters on it.
  - **On a card image, a plain patch with the current number covers the printed one.** *Decided 2026-12-25, from the same comparison.* It uses the same two colours. The arrow sits just outside the card's edge, level with the number and not to its right, because a symbol never sits on card art. The patch holds only a number, never one of Null Signal's symbols, and an unchanged number is never covered.
    - On 60 cards picked at random from both publishers, ice strength, play and install costs, and advancement requirements each sat in nearly the same place on every card. Trash costs need one place per publisher. Rez costs and icebreaker strength were not measured, and a few special printings need their own place.
    - On a crowded table the patch is bigger than the printed number, so it can cover the start of a card's name. U1's prototypes check this.
  - Counters work the same way with either card style.
  - Not everything needed is sent to the browser yet, such as the reasons a number changed and how many subroutines a rezzed ice has now. Each new field goes through the seat filter and the `seat-view-checker`.
- **Which way a card is turned.** *Decided 2026-12-24, from a mock.* Every card in hand stands upright, ice included. Ice turns sideways as it is installed, and a rezzed digital face then reads level. The rest follows the CR. Installed ice is always sideways (CR 8.5.3b). Agendas, assets and upgrades stay upright when installed (CR 8.5.3a), and cards in a server's root all face the same way, so nothing hints at their type (CR 4.6.6f). Facedown cards in Archives lie sideways, whatever their type (CR 4.4.6b).
- **The hand opens from a button, on every screen.** *Decided 2026-12-25 for a phone, from a working mock of a late-game board, and 2026-12-26 for a computer, from still pictures.* The hand is hidden until it is wanted. A button shows how many cards are in it, and opens the whole cards over the board; the same button closes it. Both seats use it. This replaces keeping the hand always in view on a computer: cards in hand now show their full face, and a hand of those does not fit beside a crowded board.
  - It is the same hand in the one layout on every screen, not a second layout.
  - The room it frees goes to the cards on the board. In the phone mock, server cards grew from 48 to 62 pixels wide and rig cards from 60 to 74. In the computer mocks, a player's own late-game cards grew from 66 to 75 wide in servers and from 76 to 100 in the rig.
  - On a computer, the button is in the player's own side panel, so nothing sits below the cards. *Decided 2026-12-26, from a mock.* The phone mock has it in the left column, just above that panel.
  - The open hand covers part of the board, so the two are used in turn: the player picks a card, the hand slides away, and the legal servers light up with what each one costs. On a computer, both side panels stay in view, so credits and clicks can still be read.
  - The mocks also open the hand by themselves when the player's turn starts. U1's prototypes try that before it is fixed.
- **Identities are in the side panels.** *Decided 2026-12-26, from mocks on both screens.* Each player's panel shows their identity's picture, name, and faction logo, and never its ability text, because abilities vary too much in length. Clicking or tapping the panel opens the full card. U4 builds this.
  - The panel keeps the changing numbers in view: credits, clicks, agenda points, cards in hand and the most that can be kept, counters on the identity, and bad publicity for the Corp or tags, core damage, link, and memory for the Runner.
  - A phone has no room for all of that in the panel. The board layout says [where each number goes](../board-layout.md#the-side-panels).
  - What the panel shows for a player who uses card images is still open.
- **About and licences.** *Decided 2026-12-23.* The menu has an "About and licences" panel, on desktop and phone, in U7. It carries what the repos' `NOTICE` files say: the game is unofficial and not endorsed by Null Signal Games, Fantasy Flight Games, R. Talsorian Games, or Wizards of the Coast; the Netrunner and Android trademarks; and that card text, rules text, and card images are not relicensed. It credits each borrowed asset with its source, its licence, a link, and what we changed: symbols, logos, fonts, and the sounds from U8. It names our own MIT licence and links the full licence texts of the open-source packages shipped to the browser, taken from the build and not typed by hand. A test fails if a shipped asset or package has no entry. Phase 6 adds a privacy notice there when sign-in arrives.

## Not yet decided

- **The board layout.** Blocks: U1. The leading choice is the mirrored table: each seat's own side at the bottom, servers as columns with ice hanging toward the Runner, drawn flat, and during a run the attacked server's ice comes forward to a center stage. The others compared on 2026-11-23 were a stage and strip (servers shrink to a strip, the center shows what matters now) and sideways lanes (each server a row, ice pointing across at the Runner's rig). U1 starts by building clickable prototypes of the leading choice, and of the stage and strip if wanted, on a Learn to play match in the browser pane. The maintainer plays them before the layout is fixed. On 2026-12-23 Nathaniel looked at still mocks of the Corp, Runner, and spectator views, and the mirrored table felt right for the Corp. The prototypes include a crowded late-game board (four remotes, up to four ice on a server, 13 cards in the rig), because an early-game board hides the tight spots. The phone part is settled: one side at a time (see [Decisions](#decisions-for-a-human)). The [board layout](../board-layout.md) page gathers what is decided, what has only been tried in a mock, and what is still open.
- **Where and how the board shows a card being played or installed, and what is being accessed.** Blocks: U1. Today the /play/ side panel lists them in "Accessing" and, from CR audit slice 6c, "Being installed" (a facedown Corp card shows only as a facedown card, CR 10.2.2a). That placement is a stopgap (Nathaniel, 2026-12-05): U1's clickable prototypes try where these belong on the board (for example in the center stage, or beside the side they belong to), and U4 draws them in their final form. The engine already sends each seat what it may see, so moving them is a client change only. *Tried in the mocks (2026-12-26):* an accessed card opens large at its server, and a picked card stays in view at the right on a computer. The [board layout](../board-layout.md#accessing-a-card) has the details.
- **How big the cards in an open hand are.** Blocks: U1. The prototypes start at 168 × 235 on a computer, with an enlarged card of 240 × 336 (see the [board layout](../board-layout.md#card-sizes)). The size on a phone is open.
- **The details of the slide-up hand.** Blocks: U1. The mocks cover both players on both screens, with up to five cards in hand, including each player's own turn. Still open: where the button goes on a phone, how a hand of more than five cards fits, and whether the hand opens by itself when a turn starts (the mocks open the Corp's and not the Runner's). U1's prototypes try these, on a real phone too.
- **Which card style a new player starts with.** Blocks: offering digital card faces in the game. Both styles stay (see [Decisions](#decisions-for-a-human)). U1's prototypes show the same board both ways, at hand size and table size, on desktop and on a sideways phone, and the maintainer picks the starting one after playing them.
- **Where the pictures on the digital card faces come from.** Blocks: offering digital card faces in the game. *Decided 2026-12-25:* every card size shows a detailed scene, not a simple drawing on small cards. A digital face cannot use a publisher's card art, so the scenes are our own. Still open: whether every card gets its own scene, and in what order they are made. Twelve are finished and kept (2026-12-26), and most of the mock's pictures are placeholders.
- **Where the sounds come from.** Blocks: U8. A free sound library whose licence allows use in a public game (CC0, for example), sounds made for the project, or a paid pack. Each file's source and licence is recorded beside it.

## Tests

- Each slice adds tests for its board-model logic in `tests/client/*.test.ts`, in the style of `board.test.ts`: a snapshot in, a model out.
- U0's host changes get tests in `src/match.test.ts`, including that an anchor never names a card the seat may not see.
- The visibility fuzz (audit tool 1.7, session P1-e) sweeps every seat snapshot. Any field this plan adds must be inside that sweep before the slice merges.
- Each slice ends with one full Learn to play match played by hand through `/play/`, both seats, with what broke written into the PR.
- Each slice's PR also carries a `play-check` contact sheet (every seat, sideways phone and desktop, at each turn, run, access, and the end), a UI Design Review of those screenshots, and a `seat-view-checker` report on the diff. Before U1, `play-check`'s phone screenshots move from a portrait phone width to a landscape phone size.
- The `play-check` contact sheet carries an axe-core accessibility table. A slice leaves no new critical or serious failure in what it built, and lists any it did not fix under "Found, not fixed". U7 clears the critical and serious failures that remain.
- U1 and U2 add keyboard tests to the browser tests (`npm run test:browser`): the board can be played without a mouse, focus moves in a sensible order, and the space bar presses the primary button.
- Nothing here needs an engine change. If a slice finds it does (a missing field in `getPublicView`, say), that is an engine PR with its own test and a maintenance release, per the [git hygiene](../git-hygiene.md) policy.

## Out of scope

- Discord sign-in, the embedded app SDK, matchmaking, the deck library, and deployment. Those are Phase 6.
- A deck builder. Decks come from NetrunnerDB, per the Phase 6 design.
- Themes other than the faction themes in U7, cosmetics, emotes, music, and a turn timer.
- Arena's art, card frames, fonts, effects, sounds, and exact layout. The reference is how it plays.
- Changes to the verification table. Those are in the [verification table plan](done/verification-table.md).
- A second layout, or letting the player choose one. Revisit after Done if playing shows a need.
- A portrait layout for phones or tablets.

## Done

Two people can play a full Learn to play match through `/play/` without the flat list, on a desktop and on a phone-sized landscape frame, and each sees only their seat. Each plays from their own side of the board with one primary button, and a turn with no decisions needs no clicks beyond the plays themselves. A spectator can follow that whole match and sees neither hand. The board's events have sound, which each player can mute. Then this plan moves to `docs/plans/done/`.
