# Design canvas

The finished mocks of the table are on one private canvas (a Claude design artifact) called "Netrunner table: current design". This page says what the canvas is for, what goes on each of its pages, and what to update when Nathaniel approves a change.

*Agreed with Nathaniel, 2026-12-26.* The canvas is private and this repository is public, so its link is never written here. Ask Nathaniel for it.

## What it is for

- **It shows the current design, all in one place.** It is not a history. Older versions stay in Nathaniel's `art-preview` folder.
- **It does not decide anything.** Decisions are in the [product UI plan](plans/product-ui.md#decisions-for-a-human), and the details are in the [board layout](board-layout.md), the [card standard](card-standard.md), and the [art guide](art-direction.md). If the canvas and one of those differ, the written page wins, and the canvas gets fixed.
- **Being on the canvas does not make something final.** The guides say how settled each part is.

## What goes on each page

| Page | What is on it |
|---|---|
| Computer | the match on a computer window: a row each for the Runner, the Corp, and a spectator |
| Phone | the same, on a sideways phone |
| Runs and effects | how runs, ice, and netspace look, and how a run can end |
| Cards | card pictures, card backs, and card and button states |
| Factions | the look of all twelve factions |
| Ideas | things not decided and not on the tables yet |

- **On Computer and Phone, each row follows a match from left to right.** The same moment sits in the same column in every row.
- **A gray note marks a view that is not drawn yet.** The [board layout](board-layout.md#views-not-drawn-yet) has the full list.
- **Titles say whose view it is, then the moment:** "Runner: open hand".
- **Every screen on Computer and Phone uses one pairing**, Jinteki against Anarch, so that they are easy to compare. The Factions page shows the rest.

## Keeping it tidy

- **Replace a screen. Do not add a second version beside it.**
- **Before-and-after comparisons do not go on the canvas.** Show them to Nathaniel in the conversation.
- **When an idea goes on the tables, take it off Ideas.** Do the same when an idea is turned down.
- **A new page, or a new kind of screen, is Nathaniel's choice.** Ask first.

## When a change is approved

New work is shown to Nathaniel first, and goes on the canvas only after he says yes. His yes to a change also covers bringing the canvas and the written pages into line with it. Merging a pull request is still asked separately.

1. **List every place the change shows.** Check all three views (Runner, Corp, spectator) on both screens, early and late in the game, and then the other four pages. A number or a button is often on more screens than the one it was noticed on.
2. **Update those screens together**, starting from the canvas as it is now and not from an older copy.
3. **Take away what the change replaces:** old screens, the idea on Ideas, and the gray note if a missing view is now drawn.
4. **Update the written pages** in one pull request: the guide the change belongs to, the plan's decisions or open questions, and the list of [views not drawn yet](board-layout.md#views-not-drawn-yet). Say whether each part is decided, proposed, or tried.
5. **Look at the canvas itself afterwards.** Count the screens on each page that changed, and check that nothing is missing, cut off, or overlapping. A screen whose file is over about 2 MB does not appear, and gives no error.
6. **Tell Nathaniel what changed and what was left undone**, and why.
