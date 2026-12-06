# Home folds projects, and the phone filters from Home

Home has no rule between projects: space alone sets their groups apart, in the desktop's In progress column and in the
phone's By project list. A chevron after Ideas on each project's heading folds its cards away and opens them again,
kept in this browser. The In progress column is 336px wide, up from 272px, to give the chevron room on the heading's
line in every skin. On a phone the Projects filter sits on Home, beside By status / By project, and applies again.

## Detail
- **The owner chose "collapse the project"** over "show or hide the project": a folded project keeps its heading, with
  Chat, Ideas and the chevron, and only its cards go.
- **Revisits `2026-12-05-no-projects-filter-on-the-phone-and-every-project-notifies`** for the phone's filter only.
  `ProjectFilterProvider` no longer shows every project at phone width, so the filter applies on the phone's Home,
  Board and New idea, and a filter set on the desktop at the same origin applies there too. ☰ still doesn't hold
  Projects shown, and every project still notifies.
- **The filter on the phone** is the header's `ProjectFilter`, placed in PhoneHome's `.controls` row after the
  By status / By project group, at its own width. Its sheet spans that row, over the scrim, with 44px rows; a tap on
  the scrim or Esc closes it. The header's own copy stays hidden at phone width. With one project it isn't shown, as on
  the desktop. The phone's Board has no filter of its own: it follows what Home set.
- **Folds are kept in this browser,** in `localStorage` `hive.foldedProjects`, a JSON list of project ids, in one store
  (`components/foldedProjects.ts`, through `useSyncExternalStore`) that every heading reads and other tabs follow
  through `storage` events. A removed project's id stays in the list, unread.
- **The toggle** is a small square `Button` after Ideas (24px, 44px on a phone), with `controls.fold`, the
  `chevron-down` the Projects page's rows use, `aria-expanded` and `aria-controls` on what it folds, named
  "Fold <project>" or "Unfold <project>". The chevron points down while the cards show and right while they're
  folded, as Home's entry toggles and the Projects rows turn. By status's Projects list has no toggle, since it lists
  no cards.
- **The column is 336px** (`--progress-col-width`), the owner's choice over a chevron before the mark, which put the
  names out of line with the tiles and still left too little room, and over 300px, which kept "claude-hive" with an
  asking Chat on one line only in Andon (Fluent calm, Swiss precision and Hyperlegible need 302, 335 and 324px).
  Home's list keeps 553px at the narrowest desktop width where the column shows (961px), where no entry overflows.
  Very long names, such as hallebrews.beer, still drop Chat, Ideas and the chevron under the name in Swiss precision
  and Hyperlegible.
- **What folds:** in the column, the tiles or "Nothing in progress."; on the phone's By project, the project's
  entries, tiles and that line. They stay in the page, `hidden`. A folded project's entries still count in Home's count
  and still notify, and a needs-you entry folded on the phone's By project shows under By status.
- **Spacing:** the column's gap between groups stays `--space-7`, three times the gap inside a group; the ink rule and
  the padding above it are gone. The phone's By project groups get `--space-6` above them on top of the page's gap,
  with no hairline. `--project-rule-width` stays defined, as `tokens.test.ts` pins it, and no stylesheet reads it.
