---
version: 1
slug: "src-pages-card-tsx"
primary_target: "src/pages/Card.tsx"
related_targets: []
---

# The card page

**Scope:** the card page (`src/pages/Card.tsx` and what it draws: the lane strip, `Chat`, `PendingCard`, `LaneBar`, `BriefPanel`, `SpecView`), in every skin and theme. Visitor mode: Operate.

**Audience and job:** the owner, all day: read the lane's chat and what it produces, answer the session's question, press the lane's action.

**Constraints:** PRODUCT.md; DESIGN-PRINCIPLES.md (role tokens only; a skin changes token values only); the line icon set and the plain-words voice are binding. Rework within the screen: every part stays, with what it does.

**Unresolved:** how the coupon track and the Card state setting share a tile or a Home entry without saying the state twice (not on this screen).

## Direction contract

THESIS: The card page is where the owner reads and decides. It refuses the category's issue page where every control shouts: one loud thing at a time, the question or the lane's action.

OWN-WORLD: Andon, the default skin: graphite shell, floor-grey ground, light work panes; lamp amber only for needs you, red only for stopped; working stays dim. Barlow Semi Condensed labels, IBM Plex Sans to read in. Fluent calm, Swiss precision and Hyperlegible are the same structure in their own tokens.

STORY: The owner sees where the card is in its journey, reads what the session said and produced, settles the question, and moves the card on.

FIRST VIEWPORT: Graphite header; under it the coupon track as the lane strip: ten stubs, finished lanes filled and clickable, the current lane carrying its state. In Refine, Mockup and Spec the chat is the left half, its question card the only lit element while a question waits, and the right half is the brief, mockup or spec at reading size under its lane bar, whose actions go quiet while a question waits. In the hands-off lanes the chat is a 24rem side column and the lane's work takes the rest. The reply field and Send share one height, and Send is the reply row's only button.

FORM: Andon board, first on my grounded list and impeccable's pick (the roll assigned the third), with the coupon track from the jet-age ticket-wallet challenger as its signature move. seed:6b7dc68c79a39652. Pinned by the owner in the decision round.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## One focus per lane

Spec: `docs/specs/2026-12-07-calmer-card-page-one-focus-per-lane.md`. The lane bar holds every lane action once, at every width. Below 60rem the page stacks and the chat is one closed row.

| Lane | Layout | The focus | What goes quieter or folds |
| --- | --- | --- | --- |
| Ideas | even | The idea, with Save | Keeps its look |
| Refine | even | The brief; a question while one waits | The route line and switches sit after the brief, under a hairline |
| Mockup | even | The mockup | The brief folds to one row |
| Spec | even | The spec; a question while one waits | One state line; Put back, Keep it after all and the amendment are plain lines |
| Plan | side | The plan | |
| Build | side | The checklist, under what sent the card back | |
| Check | side | The Check round | Build folds |
| Try it | side | The app and the test guide | Check, Build and Plan fold |
| Ship | side | What Land on main will do | Check, Build and Plan fold |
| Done | side | The spec, with the landed commit in the side column | Check, Build and Plan fold |

## Finish review

Verdict (2026-12-07, impeccable's finish reviewer on the built page, every lane and state in Andon Light at 1440, 900
and 390, each lane's main state in the four skins, Light and Dark): the build holds the direction and the mockup in
nearly every lane, state, skin, theme and width. Three material fixes, the first two applied:

1. A stopped card had no lit way on: the error line lost its buttons and the bar lit nothing, or the lane's ordinary
   main action. Fixed: the error line's first action on offer is the bar's main button, as the mockup draws it.
2. Try it's closed chat row said "2 messages · No messages yet". Fixed: a chat with no session message shows its
   newest message.
3. Spec's reason line says "Wait for the spec writer to finish" while a question waits. Older than this card, in
   shared `laneActions.ts`; left as a follow-up in `docs/CLAUDE_TODO.md`.

Keep: the 24rem side column with boxless session messages, the single quiet bar with Accept lit in Try it, and the
stacked order (lead, bar, closed chat row, work). Don't add lane buttons back into the chat or under an error line.
