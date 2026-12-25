---
version: 1
slug: "src-pages-board-tsx"
primary_target: "src/pages/Board.tsx"
related_targets: []
---

# The Board

**Scope:** the Board (`src/pages/Board.tsx`, a panel per project in `BoardProject`), in every skin and theme. Visitor mode: Operate.

**Audience and job:** the owner: see every card of every project at once, how far it is and which need them, and open one. It is an overview: Home is where they act.

**Constraints:** PRODUCT.md, DESIGN.md (the established world), DESIGN-PRINCIPLES.md, CONCEPT.md's Board. Simplified on the owner's ask, 2026-12-25 (`docs/changelog/2026-12-25-board-as-an-overview.md`).

**Unresolved:** none.

## Direction contract

THESIS: The Board is the line seen whole. It refuses the kanban where every tile shouts: a card is one quiet line, and only the cards that need you are lit.

OWN-WORLD: The established world in DESIGN.md: Andon by default, the same structure in every other skin. Each line carries the coupon track as thin bars, its current stub standing up from them, lit only for needs you and stopped.

STORY: The owner scans the lines, finds the few lit cards, and opens one.

FIRST VIEWPORT: Graphite header, the title with what the Board holds, the ten lanes' names once, then a panel per project headed by its mark, name and counts. Under it a line per card, the furthest first: title, track, state in words. Under 60rem the lane is said in words and the track goes under the title.

FORM: Extends the established world in DESIGN.md (Andon board, seed:6b7dc68c79a39652); no new roll.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
