# Card standard

How our own digital cards look, in one place: what is on them, how big they are, and what they show at each size.

Digital cards are one of two card styles each player can [choose](plans/product-ui.md#decisions-for-a-human); the other is the original card images. Slice U1 of the [product UI plan](plans/product-ui.md) tries both, and which one a new player starts with is [not yet decided](plans/product-ui.md#not-yet-decided). This page is the standard for the digital ones.

Each part says whether it is **decided** or **proposed**. The decisions are recorded in the [plan](plans/product-ui.md#decisions-for-a-human), which wins if the two ever differ. The proposals come from measuring the mocks on 2026-12-25. Sizes are in screen pixels, on a 1440 × 810 computer window and an 844 × 390 sideways phone.

## What a card is

*Decided 2026-12-24.*

- A real card with its printed text (CR 1.2.1), never one we made up.
- The frame and the picture are our own. No publisher's art, frame, card back, or company logo.
- Null Signal's game symbols and faction logos may be used. They are not redrawn, and are credited in About.
- One standard layout, close to where the CR says things go on a card (CR section 2).

## Pictures

*Decided 2026-12-25.* Every card size shows a detailed scene. Small cards do not switch to a simple drawing, and do not drop the picture.

So a scene has to work at the smallest size too: one strong shape, one strong colour, and a crop that survives a long name. [Pictures for our own cards](art-direction.md#pictures-for-our-own-cards) says how to make them, and [how much of a picture shows](art-direction.md#how-much-of-a-card-picture-shows) at each size. Look at a new picture on a crowded phone table before calling it finished.

## Where things go

*The layout is decided. The table is how the mocks carry it out, and is proposed.*

| Part | Place | On |
|---|---|---|
| Cost to play, install, or rez | top left; a round badge for play and install, an eight-sided one for rez | all but agendas and identities (CR 2.3) |
| Name | along the top, beside the cost | every card (CR 2.1) |
| Unique mark ◆ | before the name | unique cards (CR 2.2.1) |
| Advancement requirement | top right, in a circle; bottom right on the smallest cards | agendas (CR 2.4) |
| Faction logo | top right; on small cards, a right-hand corner of the picture | every card that is not neutral (CR 2.13.2) |
| Memory cost | right of the install cost | programs (CR 2.8) |
| Agenda points | on the left, at the foot of the picture; bottom left on small cards | agendas (CR 2.5) |
| Strength | bottom left, in a half circle | ice and icebreakers; other programs show a dash on the enlarged card (CR 2.7) |
| Type | along the bottom on small cards, above the rules text on the enlarged one | every card (CR 2.15) |
| Trash cost | bottom right, in the trash symbol | cards that have one (CR 2.6) |
| Influence | bottom middle, as five dots | the enlarged card only (CR 2.14) |

Two known differences from a printed card: every name runs along the top, where some printed types have it under the picture (CR 2.1.1), and ice's type reads level instead of running up the side (CR 2.15.1).

## What each size shows

*Proposed.* The enlarged card shows everything. Smaller cards drop what the player does not need at a glance.

| | In hand | On the table | Enlarged |
|---|---|---|---|
| Name with ◆, picture, frame colour, faction logo | yes | yes | yes |
| Strength, trash cost, advancement requirement, agenda points | yes | yes | yes |
| Cost | yes | only until it is paid; rezzed ice keeps it on a computer | yes |
| Type | one word | one word | in full, with subtypes |
| Memory cost | yes | no | yes |
| Rules text, flavour text, influence | no | no | yes |

The one word is the card's subtype if it has one (Barrier, Virus, Transaction), and its card type if not (Resource, Upgrade). An icebreaker shows which kind it is, such as Fracter. Assets are the exception: they show Asset, because many of their subtypes, such as Advertisement, are too long for a small card. An ambush still shows Ambush. The enlarged card gives the subtypes in full.

## Sizes

*Proposed.* Width × height, before a card is tilted in the hand. A normal table is an early or middle game. A crowded one is the late-game mock: seven servers, up to four ice on one, and 13 cards in the rig.

| Card | Computer, normal | Computer, crowded | Phone, crowded |
|---|---|---|---|
| In hand | 132 × 182 | 110 × 154 to 122 × 172 | 100 × 140 |
| In a server | 98 × 138 | 66 × 92 | 62 × 87 |
| In the rig | 98 × 138 | 76 × 106 on your side, 76 × 92 on the other | 74 × 103 |
| Installed ice | 138 × 98 | 92 × 66 on the other side, 92 × 58 on your own | 64 × 50 |
| Enlarged | 205 × 286 | the same | 160 × 223 |

- Upright cards keep the printed shape, 5 to 7, where there is room. Ice and the other side's rig may be squashed to fit a crowded table. The picture is cropped, never stretched.
- With more than seven servers, the phone mock shrinks server cards further, to 44 × 62 with ten.
- A card that can be tapped is never less than 44 pixels either way.

## Lettering

*The fonts are decided, 2026-12-25. The smallest sizes are proposed.*

- **On cards: IBM Plex Sans Condensed**, for names, types, numbers, and rules text, and for the counters beside a card.
- **Everywhere else: Chakra Petch**, for the panels, buttons, and server labels.

Both are free to use in a public game (SIL Open Font License), and are credited in About. The game itself still uses a plain system font.

Plex replaced Chakra Petch and Source Serif 4, which the first mocks used on cards. In the same space its small letters come out about 13% taller for types and 15% taller for names, and its 3, 6, and 8 are easier to tell apart. It was compared with 18 other free fonts on real card words, and drawn on the late-game tables. It has not been tried on the enlarged card's rules text.

| | Smallest allowed | In the first mocks, up to seven servers |
|---|---|---|
| Name | 10 | 10.3 to 17 |
| Type | 9 | 9 to 15 |
| Any number on or beside a card | 10 | trash cost is only 8.5 on small cards |
| Rules text on the enlarged card | 14 | 9.6 on a computer, 7.5 on a phone |

- Names, types, and strength are dark (`#15181D`) on a pale strip or badge. Costs and agenda points are white on a dark badge. Nothing sits straight on the picture. The lowest contrast measured for the dark lettering was 11:1, on a strength badge. The usual minimum is 4.5:1.
- With Plex, on the phone mock with the slide-up hand and seven servers, the smallest name is 10.25 and the smallest type is 9.25.
- A long name wraps, up to three lines, and shrinks to the minimum before any of it is cut.
- If the rules text does not fit at 14, the words go in a panel beside the card, so nobody has to read tiny print.

## Frame colours

*Decided: the frame's colour is the card's own faction, and neutral is never a faction colour. Proposed: the exact colours.* These are deeper than the [theme accents](art-direction.md#at-a-glance), because they sit around a picture and not on a dark table.

| Faction | Frame, light to dark | Edge | Strip behind the type |
|---|---|---|---|
| Haas-Bioroid | `#9A6BC0` to `#4A2470` | `#30134D` | `#F1E9F8` |
| Jinteki | `#D4504A` to `#7C1518` | `#4F0A0D` | `#FBE7E4` |
| NBN | `#F2BE3A` to `#A87208` | `#6B4704` | `#FFF6DC` |
| Weyland Consortium | `#4F8F6F` to `#1B4634` | `#0F2E21` | `#E3EEE5` |
| Anarch | `#E2703C` to `#8E2F14` | `#5E1D0B` | `#FCEBDD` |
| Criminal | `#3E86D6` to `#123F82` | `#0B2A5A` | `#E4EFFB` |
| Shaper | `#7DB648` to `#36661C` | `#22440F` | `#EEF6E2` |
| Adam | `#B9A861` to `#6A5C23` | `#453B12` | `#F7F2DD` |
| Apex | `#B5583F` to `#5C2013` | `#3B120A` | `#F9E8E1` |
| Sunny Lebeau | `#8A8F98` to `#40444C` | `#25282E` | `#F0F1F3` |
| Neutral, both sides | `#FFFFFF` to `#DFE2E6` | `#8C9199` | `#F7F7F6` |

Neutral cards are white with no logo, as printed ones are (CR 2.13.2). Colour is never the only cue: every other card also carries its faction's logo.

## Counters and changed numbers

*Decided 2026-12-24; the exception decided 2026-12-25.*

- **Counters sit just outside the card's right edge, starting at the top**, on upright and sideways cards alike. They never cover the card. Each kind has its own symbol and a count (CR 1.9.5).
- **The exception: under the card, for cards in a server where space is tight.** Space is tight when the hand has moved into its [slide-up tab](plans/product-ui.md#decisions-for-a-human), as on a sideways phone. The width this saves is part of what lets those cards grow from 48 to 62. The rig keeps its counters at the right edge, on a phone too.
- **A changed number shows its current value only**, on amber with an up arrow when raised, or on blue with a down arrow when lowered. The arrow sits just right of the number.
- Pointing at it, or tapping the card on a phone, shows what changed it.

## Direction, and facedown cards

*Decided 2026-12-24, except where marked.*

- Every card in hand stands upright, ice included. Ice turns sideways as it is installed (CR 8.5.3b).
- Agendas, assets, and upgrades stay upright, and all face the same way (CR 8.5.3a, 4.6.6f).
- Facedown cards in Archives lie sideways, whatever their type (CR 4.4.6b).
- The other player sees the owner's [card back](art-direction.md#card-backs) and any counters on it, and nothing else (CR 10.2.2a).
- *Proposed:* you see your own facedown card with a dashed edge and a darkened, striped picture. The word "Facedown" is added where it fits.

## What the mocks still get wrong

The table mocks were brought up to this page on 2026-12-25: Plex on the cards, the unique mark, the memory cost on programs in hand, and trash costs of at least 10. What is left:

- **Some lettering is below the minimum** on the late-game phone mocks that keep the hand on the table. Pennyshaver's name is 8, Nico Campaign's is 9.25, and the types on Anoetic Void and Urtica Cipher are 8.25 and 8.5. The slide-up hand gives cards enough room to avoid this, up to seven servers.
- **The enlarged card's rules text** is too small to read comfortably.
- **Most pictures are placeholders.** Six cards have finished scenes, chosen on 2026-12-25, and five of those are on the table mocks.

## Not yet decided

- **Everything marked proposed** above.
- **Where the detailed scenes come from.** The kind of picture is settled. Whether every card gets its own, and in what order they are made, is not.
- **More than seven servers on a phone.** The lettering drops to about 8, below the minimum. Recommended: show fewer words on each card before going below it.
- **Counters on ice where space is tight.** Ice is stacked, so there is little room under it. No mock shows this yet.
- **The enlarged card on the table.** It has been drawn on its own, but not over a table mock.
