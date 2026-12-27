# Card standard

How our own digital cards look, in one place: what is on them, what they show, and how small their lettering may get. Where cards sit on the table, and how much room they get, is in the [board layout](board-layout.md).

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

*Decided 2026-12-26, from a sheet of one real card of every type.*

| Part | Place | On |
|---|---|---|
| Cost to play, install, or rez | top left; a round badge for play and install, an eight-sided one for rez | all but agendas and identities (CR 2.3) |
| Base link | top left | Runner identities (CR 2.9) |
| Memory cost, or memory limit | right of the cost or link | programs (CR 2.8), Runner identities (CR 2.10) |
| Name | along the top, beside the cost | every card (CR 2.1) |
| Unique mark ◆ | before the name | unique cards (CR 2.2.1) |
| Advancement requirement | top right, in a circle | agendas (CR 2.4) |
| Strength | bottom left, in a half circle | ice and icebreakers (CR 2.7) |
| Agenda points | bottom left, on the agenda symbol | agendas (CR 2.5) |
| Faction logo | bottom middle, left of the influence dots; left of the type word on a board card | every card that is not neutral (CR 2.13.2) |
| Influence | bottom middle, as five dots | cards that have it (CR 2.14) |
| Type | above the rules text on a full card, along the bottom on a board card | every card but an identity in its panel (CR 2.15) |
| Trash cost | bottom right, in the trash symbol | cards that have one (CR 2.6) |
| Subroutine count | bottom right, as the subroutine symbol and a number | rezzed ice on the board |
| Deck size and influence limit | the bottom corner a printed card uses: left for the Corp, right for the Runner | identities (CR 2.11, 2.12) |
| Counters | [outside the card](#counters-and-changed-numbers) | any card |

Known differences from a printed card:

- Every name runs along the top, where some printed types have it under the picture (CR 2.1.1).
- Ice's type reads level instead of running up the side (CR 2.15.1).
- The faction logo is in the bottom middle, not in a corner (CR 2.13.2).
- Agenda points are at the bottom left, not halfway up the left side (CR 2.5.1).
- A program that is not an icebreaker shows nothing for strength, where a printed one has a dash (CR 2.7.2).
- The subroutine count is ours. No printed card has one.

## What each card shows, and where

*Decided 2026-12-26.* There are two faces. The **full** face shows everything. The **board** face drops what a player does not need at a glance. Size is separate: a crowded table draws the same board face smaller.

| Where the card is | What you see |
|---|---|
| Your hand | full, upright, ice included |
| An open pile, or a list to choose from | full, upright |
| Pointed at, or long-pressed on a phone | full, enlarged |
| Being played, accessed, or encountered | full |
| Rezzed Corp cards, and the Runner's installed cards | board |
| Your own facedown cards | board, marked facedown |
| Identities | the picture, name, and logo in the player's [side panel](board-layout.md#the-side-panels); full, enlarged, when it is opened |
| Score areas | board |
| The other player's facedown cards | their card back, and any counters |
| The other player's hand, and both decks | card backs |

Ice lies sideways everywhere but in a hand, an open pile, or a list.

| | Full | Board | Your own, facedown | Identity, in its panel | Scored agenda |
|---|---|---|---|---|---|
| Name with ◆, picture, frame colour, faction logo | yes | yes | yes, picture darkened | yes | yes |
| Cost | yes | no | yes | none | none |
| Strength, trash cost | yes | yes | yes | none | none |
| Advancement requirement | yes | none | yes | none | no |
| Agenda points | yes | none | yes | none | yes |
| Type | in full, with subtypes | one word | one word | no | one word |
| Subroutine count | no, the text shows them | yes | no | none | none |
| Base link | yes | none | none | yes | none |
| Memory cost, or memory limit | yes | no; the Runner's panel shows memory | none | yes; on a phone, on the button for the Runner's side | none |
| Rules text, flavour text, influence, deck size, influence limit | yes | no | no | no | no |
| Counters | yes | yes | yes | yes | yes |

- **You can always open the full face of a card you are allowed to see**, by pointing at it or long-pressing it. An identity opens with a click or a tap on its panel.
- **The one word** is the card's subtype if it has one (Barrier, Virus, Transaction), and its card type if not (Resource, Upgrade). An icebreaker shows which kind it is, such as Fracter. Assets are the exception: they show Asset, because many of their subtypes, such as Advertisement, are too long for a small card. An ambush still shows Ambush.
- **The subroutine count is the number the ice has now**, not the printed one. Tyrant and News Hound, among others, gain subroutines during play.
- **When a small card runs out of room**, the type word goes first. That happens on crowded ice with a long word, such as Code Gate, and a changed strength of two digits. Cards in the same area shrink together.
- *Proposed:* three ice have a trash cost as well as subroutines (Chrysalis, Herald, and Sapper). The trash cost keeps the corner and the count goes to its left.
- With [card images](plans/product-ui.md#decisions-for-a-human), the whole card shows everywhere, in the same places.

## Shape and size

*Proposed.* An upright card keeps the printed shape, 5 to 7, where there is room. The picture is cropped, never stretched. The [board layout](board-layout.md#card-sizes) says how big a card is in each place. However small it gets, the lettering minimums below still hold.

### Picture and text box

*Decided 2026-12-26, from a sheet with an ordinary card and an identity for each faction.* The picture and the text box are the same size on every full card, however many words it has. Identities are the one exception: all of them share one bigger picture and a shorter text box.

| Full card, upright | Picture | Text box |
|---|---|---|
| Every card but identities | 31% of the card's height | 42% |
| Identities | 44% | 29% |

- **Why identities.** Most Runner identities show a person, and a person needs the height. At this size an identity shows nearly the whole picture.
- **The cost is less room for words.** Measured on all 138 identities, without flavour text. At the mocks' lettering size, the rules text fits as it is on 116, at no less than 88% on 16 more, and smaller than that on six (Skorpios Defense Systems is the longest, at 70%). The mocks' size is below the [minimum of 14](#lettering), though. At 14 on an enlarged card of 240 × 336, it fits on 72, where the ordinary box would fit 124. The other 66 need the panel beside the card.
- **Flavour text goes first.** It is dropped before the rules text shrinks below 88%.
- **Full ice, sideways,** has the same picture column on the left of every card, about a third of the card's width.
- **Board cards** do not change. Their sizes are in the [board layout](board-layout.md#card-sizes).
- *Tried and not chosen:* a text box only as tall as its words. It gave short cards a much bigger picture, but every card came out different.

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
| Rules text on the enlarged card | 14 | 9.6 on a computer, 7.5 on a phone; 11.3 at 240 × 336 |

- The minimums for type and rules text are for the enlarged card and the board. In hand, at 168 wide, names are 10.4 but types and rules text are only 7.9, so a card in hand is pointed at to be read.
- Names, types, and strength are dark (`#15181D`) on a pale strip or badge. Costs and agenda points are white on a dark badge. Nothing sits straight on the picture. The lowest contrast measured for the dark lettering was 11:1, on a strength badge. The usual minimum is 4.5:1.
- With Plex, on the phone mock with the slide-up hand and seven servers, the smallest name is 10.25 and the smallest type is 9.25.
- A long name wraps, up to three lines, and shrinks to the minimum before any of it is cut.
- If the rules text does not fit at 14, the words go in a panel beside the card, so nobody has to read tiny print. The card still shows its own text, made as small as it needs to be to fit its box. The box and the picture [keep their size](#picture-and-text-box). *Tried 2026-12-26* on identities, on both screens: Esâ Afontov's text falls to 11.4 on the card and AU Co.'s to 10.4, and the panel shows both at 14.

## Frames

*Decided 2026-12-26, from the same sheet.* Each faction has its own drawn frame, which looks as if it is made of something: steel for Weyland, cracked concrete for Anarch. The art guide says [what each one is](art-direction.md#card-frames).

- **The frame never moves a part or covers one.** Costs, names, numbers, and symbols stay [where they go](#where-things-go), on top of the frame. The frame may reach a little way over the edge of the picture, but never over the text box or the name.
- **Corp cards have square corners on the name strip and text box. Runner cards have cut ones,** like the [card backs](art-direction.md#card-backs).
- **The frames are drawn, not rendered in Blender.** Each faction needs one for ordinary cards and one for identities, and the five Corp sets also need one for sideways ice.
- **On a board card the frame hardly shows.** Colour, logo, and picture tell the faction there.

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
| Neutral Corp | `#DDE1E7` to `#A6AEB9` | `#525A65` | `#E9ECF0` |
| Neutral Runner | `#FFFDF6` to `#F1E8D6` | `#A0917A` | `#FCF9F2` |

Neutral cards are pale with no logo. Printed ones are white (CR 2.13.2). *Decided 2026-12-26, from a mock:* ours are a cool, light grey for the Corp and a warm white for the Runner, so that the two sides can be told apart where they appear together, such as in a card search. The Corp's is also darker, so the difference does not depend on colour. Colour is never the only cue: every other card also carries its faction's logo.

## Counters and changed numbers

*Decided 2026-12-24.*

- **Counters sit just outside the card's right edge, starting at the top**, on upright and sideways cards alike. They never cover the card. Each kind has its own symbol and a count (CR 1.9.5).
- **Where space is tight, counters on cards in a server sit under the card instead.** The board layout says [when](board-layout.md#when-space-runs-out).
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

The table mocks were brought up to this page on 2026-12-26: the board face on the table, and full upright cards in hand. With up to seven servers, no name, type, or number on the table is below its minimum. What is left:

- **The enlarged card's rules text** is still below the minimum of 14 for cards in hand. Identities meet it, on the card or in the panel beside it.
- **Most pictures are placeholders.** Twelve cards have finished scenes, chosen on 2026-12-25 and 2026-12-26, and eleven of those are on the table mocks. The other one is Brân 1.0. Of the identities, only Tāo Salonga has a finished picture. The others show their faction's background for now.

The board layout has its own [list](board-layout.md#what-the-mocks-still-get-wrong).

## Not yet decided

- **Everything marked proposed** above.
- **Where the detailed scenes come from.** The kind of picture is settled. Whether every card gets its own, and in what order they are made, is not.
- **How a card hosted on another card looks.** U1's prototypes try it.
