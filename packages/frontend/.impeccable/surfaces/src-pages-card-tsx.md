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

FIRST VIEWPORT: Graphite header; under it the coupon track as the lane strip: ten stubs, finished lanes filled and clickable, the current lane carrying its state. Left half the chat, its question card the only lit element while a question waits; right half the brief or spec at reading size under its lane bar, whose actions go quiet while a question waits. The reply field and Send share one height.

FORM: Andon board, first on my grounded list and impeccable's pick (the roll assigned the third), with the coupon track from the jet-age ticket-wallet challenger as its signature move. seed:6b7dc68c79a39652. Pinned by the owner in the decision round.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
