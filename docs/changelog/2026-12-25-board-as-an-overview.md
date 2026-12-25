# The Board is one line per card, and only an overview

Each project is a panel, and each card in it one line: its title, how far it is through the lanes, and its state in
words. A line opens its card. By lane, By project and the tiles are gone.

## Detail
- Chosen by the owner on 2026-12-25: the Board was cramped and seldom opened, and Home is where they act.
- **What left the Board:** the Add an idea field, Start, dragging an idea to Refine, a tile's Delete and Open the mockup,
  each project's Chat, and the Compact switch. Every one is elsewhere: New idea, the Ideas page, the card page, Home's
  headings and Settings' Density.
- **The landed cards stay reachable,** behind "3 landed": the Board is the only page that lists them.
- An idea has a line only when it needs you. The others are the count, which links to the project's Ideas page.
- The furthest card is first, so what is closest to landing is on top.
- **The old Board's files are deleted:** `ProjectRow`, `ProjectPanel`, `LaneSections`, `CardTile`, `boardPlacement` and
  `panelColumns`, with their tests. `ProjectHeading.tsx` stays: Home's headings use its Chat helpers.
- **Under 60rem a line has the phone's form,** its lane in words and the slim bar under the title: ten lane names don't fit
  over the tracks there, and ran over each other.
- `hive.boardLayout` is no longer read. `2026-12-11-the-rest-of-the-design-check`'s placing went with the layouts.
