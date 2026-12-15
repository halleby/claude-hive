# Folders first on Home, one hairline, and the fold takes the Next line

Home's In progress column and the phone's By project view show the folder rows first, then one hairline, then the
loose projects. A grip moves a folder only among the folders and a project only among the loose projects, and a move
stores the order as Home shows it, folders first. A project's chevron now folds its "Next:" line away with its cards.
The Projects filter lists its folder rows first too.

## Detail
- Revisits `2026-12-06-home-folds-projects-and-the-phone-filters-from-home` (no rule between projects) for the folders
  only: between two projects space alone still sets them apart. The hairline sits in the middle of the column's gap
  (`margin: calc(-0.5 * var(--space-7)) 0`), and on the phone between two sections, where `.section + .section` adds no
  padding, so the folders and the projects stand as far apart as two projects.
- Revisits `2026-12-12-next-on-its-own-page`, which kept each heading's "Next:" line, outside the fold on the phone.
  One `.foldable` wrapper per project (`display: contents`) now holds the Next line and the cards, and carries the
  chevron's `aria-controls` id. During a move `.column[data-folded] .foldable` folds the column to its headings, Next
  lines included.
- `homeUnits()` keeps a folder at its first project's place, and its tests stay. `foldersFirst()` reorders its result
  for `useHomeFolder` and `ProjectFilter`. Rejected: changing `homeUnits()` itself, which the save's slot maths and its
  tests read.
- The bands live in one `useProjectReorder` (`band` on `ReorderItem`, `moveInBand()`). Rejected: two hook instances,
  which would share one column ref, `data-folded` and Esc.
- A lone folder row has no grip: it has nowhere to go. The spoken positions count within the band ("position 2 of 2").
- Until a move on Home, the stored order stays as it was: the Board, New idea and the Projects page show folders first
  only after a move on Home stores it.
- Not covered: the phone's By status Projects list keeps the stored order, and Home inside a folder (`/?folder=`) has
  no line.
