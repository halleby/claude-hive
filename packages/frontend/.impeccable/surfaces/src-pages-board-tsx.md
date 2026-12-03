---
version: 1
slug: "src-pages-board-tsx"
primary_target: "src/pages/Board.tsx"
related_targets: []
---

# The Board

**Scope:** the Board (`src/pages/Board.tsx`, its tiles `CardTile`, By lane and By project, Compact), in every skin and theme. Visitor mode: Operate.

**Audience and job:** the owner: see every card of every project at once, where it is and which need them, and open or start one.

**Constraints:** PRODUCT.md, DESIGN.md (the established world), DESIGN-PRINCIPLES.md, CONCEPT.md's Board. Rework within the screen: every part stays, with what it does.

**Unresolved:** none.

## Direction contract

THESIS: The Board is the line seen whole. It refuses the kanban where every tile shouts: tiles stay quiet, and only the cards that need you are lit.

OWN-WORLD: The established world in DESIGN.md: Andon by default, the same structure in the other three skins. Each tile carries the coupon track, its current stub lit only for needs you and stopped.

STORY: The owner scans the line by lane or by project, finds the few lit cards, and opens one or starts an idea.

FIRST VIEWPORT: Graphite header. By lane: lanes as columns and projects as rows, each row headed by its project and dot; tiles with their title and the coupon track; Compact fits the lanes to the window and Done becomes a count. By project: a panel per project, tiles in lane order. Ideas take new cards in place.

FORM: Extends the established world in DESIGN.md (Andon board, seed:6b7dc68c79a39652); no new roll.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
