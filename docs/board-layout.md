# Board layout

Where things sit on the table, in one place: how much room each area gets, and what happens when it runs out.

The [card standard](card-standard.md) covers the cards themselves: what they show, where each part goes, and the smallest lettering allowed. This page has to respect those minimums. It applies with either [card style](plans/product-ui.md#decisions-for-a-human).

Each part says how settled it is:

- **Decided:** recorded in the [product UI plan](plans/product-ui.md#decisions-for-a-human), which wins if the two ever differ.
- **Proposed:** worked out by measuring the mocks, and not yet approved.
- **Tried:** drawn in a mock, and nothing more.

The layout is fixed in slice U1 of the plan, after Nathaniel has played its clickable prototypes. Sizes are in screen pixels, on a 1440 × 810 computer window and an 844 × 390 sideways phone.

## The table

*Decided 2026-11-23:* there is one layout for every screen. It scales from a computer window down to a sideways phone. Phones and tablets are always held sideways; a computer window can be any shape.

*The leading choice, not yet decided:* the mirrored table, drawn flat. Each player's own side is at the bottom. Servers are columns, with ice pointing toward the Runner. During a run, the attacked server's ice comes forward. The [plan](plans/product-ui.md#not-yet-decided) lists the other layouts that were compared.

*Tried, on a computer:*

| Place | What is there |
|---|---|
| Left | the other player's [panel](#the-side-panels) at the top and yours at the bottom, each with its score area. The hand button is in yours |
| Middle | the other player's cards at the top, yours at the bottom, and [netspace](art-direction.md#the-netspace-band) between them. The Runner's stack and heap stand to the left of the installed cards |
| Top right | the turn, the menu, and the log |
| Bottom right | the current step and its buttons |

**Nothing sits below your cards but their own labels and counters.** *Decided 2026-12-26, from a mock.* The hand button and the Runner's stack and heap used to be there, and that room now goes to the cards.

*Tried, for a spectator:* the Corp is at the top and the Runner at the bottom. On both screens, neither hand is drawn facedown, because the panels already show how many cards are in each (CR 4.3.4).

## The side panels

*Decided 2026-12-26, from mocks on both screens.* A player's identity is not a card on the table. Its picture and name are part of that player's panel, along with the numbers that change during a game.

- **The panel shows the picture, the name, and the faction logo, and never the ability text.** Abilities vary too much in length to fit.
- **Clicking or tapping the panel opens the full identity card.** A Close button, a click outside the card, or Escape closes it. A long ability is also shown [beside the card](card-standard.md#lettering).
- **The changing numbers stay in view:**

| Number | Whose panel | On a phone |
|---|---|---|
| Credits, clicks, agenda points | both | in the panel |
| Cards in hand, and the most that can be kept at the end of the turn (CR 4.3.6) | both | on the hand button for your own, in the panel for the other player's |
| Counters on the identity | both | a badge on the picture, when there are any |
| Bad publicity | Corp | a badge on the picture, when not zero |
| Tags, core damage, link | Runner | a badge on the picture, when not zero |
| Memory used, and the limit (CR 1.20.2) | Runner | on the button that shows the Runner's side |

*Tried:*

- **On a computer**, the picture runs across the top of the panel, 218 × 108, with the name over its lower edge. Tags, link, memory, and bad publicity show even at zero. Core damage and counters show only when there are some. The full card opens beside the panel, and the table stays visible behind it.
- **On a phone**, the picture is a strip of 102 × 42. It has no room for the identity's name, so it says whose panel it is. The full card opens in the middle of the screen.
- **More cards in hand than can be kept** turns the count amber.
- **On a phone, a prompt such as "Cleaver ready"** goes on a line under memory, so it never replaces it.

## A phone shows one side at a time

*Decided 2026-12-23.* A sideways phone shows either the Corp's servers or the Runner's side, for the whole game. A toggle switches between them. Both player panels, the hand button, the current step, and its buttons stay in place on both sides. The [plan](plans/product-ui.md#decisions-for-a-human) says when the board may switch by itself.

*Tried:* the left column holds, from the top, the other player's panel, the toggle, the hand button, and your panel. The menu is at the top right, and the current step and its buttons are below it. On the Runner's side, the stack, the heap, and the Runner's score area are in a strip along the bottom.

## The hand

*Decided 2026-12-25 for a phone, 2026-12-26 for a computer.* The hand is hidden until it is wanted. A button shows how many cards are in it, opens it over the board, and closes it again. *Also decided 2026-12-26, from a mock:* on a computer the button is in your own side panel, in place of the line that counts your hand. The phone mock has it in the left column, just above your panel. The open hand takes no room from the board, but it covers part of it, so the two are used in turn. On a computer, both side panels stay in view.

*Tried:*

- **On a computer**, five cards of 168 × 235 fit side by side between the two side panels, with nothing overlapping. Eight overlap, which hides the ends of some names and rules text.
- **On a phone**, four cards of that size fit side by side. Five overlap by 32 each, which hides the ends of some rules text.
- **When a turn starts**, the Corp's hand opens by itself. The Runner's stays closed, because most of the Runner's choices are on the table.

## Your own turn

*Tried, on both screens, for the Corp and the Runner:*

- **The box at the bottom right holds the turn:** the clicks left, and buttons for the actions that need no card, such as taking a credit or drawing. The Runner's also has "Run a server", and "Remove 1 tag" when there is one.
- **Playing or installing a card:** the player picks it, the hand slides away, and any servers it can go to or run light up. For the Corp, each server says what it costs, and on a computer there is a place for a new remote server. On a computer, the picked card stays in view at the right.
- **Running:** the Runner clicks a server, or uses the button and then picks a lit one. The box says how much ice protects it, and names only the rezzed ice.
- **Installed cards the Runner can use for a click** are outlined and carry a click symbol. Picking one shows its text and its button in the box. On a phone, the button that shows the rig counts them.
- **Installing a program with no memory free** asks which ones to trash first (CR 3.9.3b).

## Accessing a card

*Tried, on both screens and for all three views, with the top card of R&D:*

- **The card opens large at the server it came from**, over the run's path: 240 × 336 on a computer, and 210 × 293 on a phone.
- **The box at the bottom right repeats its text** at a readable size, above the buttons: steal an agenda (CR 7.1.6), or pay to trash the card or leave it (CR 7.1.5).
- **The Corp and spectators see a card back**, and a line saying that only the Runner sees the card (CR 7.1.2). They see the card itself only if it is stolen, or trashed, which puts it in Archives faceup (CR 4.4.6b). If it is left, their log says only that one card was accessed.

The Corp may look at a card accessed from anywhere but R&D (CR 7.1.2), so its view of those will differ.

## Card sizes

*Proposed, except where marked.* Width × height. A normal table is an early or middle game. A crowded one is the late-game mock: seven servers, up to four ice on one, and 13 cards in the rig. On a computer, most of your own cards are bigger than the other player's.

| Card | Computer, normal | Computer, crowded | Phone, crowded |
|---|---|---|---|
| In hand, when open | 168 × 235 | the same | not decided |
| In a server | 132 × 186 on your side, 98 × 138 on the other | 75 × 105 on your side, 66 × 92 on the other | 62 × 87 |
| In the rig | 147 × 207 on your side, 108 × 152 on the other | 100 × 140 on your side, 76 × 104 on the other | 74 × 103 |
| Installed ice | 138 × 98 | 105 × 75 on your side, 92 × 66 on the other | 64 × 50 |
| Enlarged | 240 × 336 | the same | 160 × 223 |

- **On a crowded table, a Corp's own cards gain least**, because seven servers already fill the width.
- **The hand and enlarged sizes for a computer are the ones to try first** in U1's prototypes (Nathaniel, 2026-12-26). A printed card is about 63 × 88 mm, which is about 240 × 336 at the 96 pixels an inch that browsers assume, so an enlarged card is about life size. How big that is with a ruler depends on the screen.
- **Identities have no size on the table.** They are in the [side panels](#the-side-panels). This replaces an earlier choice, made the same day, to keep them as cards at the normal board size.
- A card that can be tapped is never less than 44 pixels either way.

## When space runs out

- **Counters move under the card, for cards in a server.** *Decided 2026-12-25.* This is for when a server's column has no room for counters beside its cards, as on a sideways phone. The width it saves is part of what lets those cards grow from 48 to 62. The rig keeps its counters at the right edge on a phone. *Tried:* on a computer, every card on your own side has its counters under it, in a server or in the rig.
- **Ice may be squashed** on a crowded table. *Proposed.* A phone does this. On a computer it now happens only with five ice on one of your own servers, and then only a little (105 × 71).
- **With more than seven servers, server cards shrink further on a phone.** *Tried:* 44 × 62 with ten. Long names then fall below the [smallest lettering allowed](card-standard.md#lettering). On a computer, your own server cards are 67 × 93 with eight servers and 58 × 81 with nine.
- **A card with no room for everything drops its type word first.** *Decided 2026-12-26.* The card standard says [how](card-standard.md#what-each-card-shows-and-where).

## What the mocks still get wrong

- **Small lettering with eight or more servers on a phone.** The smallest name is 9 with eight servers, 7.75 with nine, and 7 with ten. The minimum is 10.
- **Small lettering with nine servers on a computer.** The smallest name on the Corp's own side is 8.8. With eight servers it is 10.2.
- **Score areas are words in a panel**, not cards.
- **Only identities and cards in hand can be enlarged by the player.** A card in hand is enlarged by pointing at it, on a computer only. Other cards on the table cannot be enlarged yet on either screen. An [accessed card](#accessing-a-card) opens large by itself.

## Views not drawn yet

Listed on 2026-12-26 by comparing the current mocks for each screen. Drawn for both: every view during a run, each player's own turn, open hand, and late game, and an access from R&D.

| Missing on | Views |
|---|---|
| A phone | the Runner before a run; the Runner jacking out; the Corp's view when ice ends the run; the game log |
| Both | the Corp and a spectator before a run; a spectator late in the game; advancing and scoring a card; the opening hand (keep it or mulligan); accessing a card from HQ, Archives, or a remote server; choosing between several cards to access (CR 7.3.4); cards that do something when accessed; choices and traces; looking through Archives or the heap; discarding at the end of a turn; enlarging a card on the table; the end of the game |

*Proposed order:* the other kinds of access first, because they come up in nearly every game.

## Not yet decided

U1's prototypes are where to try these.

- **The layout itself**, and everything marked proposed or tried above.
- **More than seven servers on a phone, or more than eight on a computer.** The phone mock already leaves out type words that do not fit, and long names still fall below the minimum. What to do about them is open.
- **The size of a card in hand on a phone.** The old size, 100 × 140, is too small for a full face. The mock tries 168 × 235, the same as on a computer.
- **A hand of more than five cards**, on either screen.
- **Whether the hand opens by itself when a turn starts.** The mocks open the Corp's and leave the Runner's closed.
- **What a panel shows for a player who uses card images.** The mocks use our own pictures. A strip cut from a card image has not been tried.
- **Identities that need more from the panel:** ones that flip, ones with an ability to click, and ones that change the points needed to win.
- **Where an enlarged card appears**, other than an identity. It has been drawn over the late-game table twice: a hand card in its own place, and an ice's beside it. Both cover some of the board while they are open.
- **Where a card being played, installed, or accessed is shown.** The mocks try [the right for a card being played or installed](#your-own-turn), and [the server for an accessed one](#accessing-a-card). The [plan](plans/product-ui.md#not-yet-decided) has the details. U4 draws the final form.
- **Counters on ice where space is tight.** Ice is stacked, so there is little room under it. No mock shows this yet.
