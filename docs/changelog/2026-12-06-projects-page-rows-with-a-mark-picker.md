# Projects page rows with a mark picker

The Projects page lists each project as a collapsed row: its mark, its name, its path, a "Trust warning" cue when
Claude Code doesn't trust the folder, and its rulebook in a word ("1 rule", "No rulebook"), with a chevron. A row opens to its trust warning, Rulebook section and Remove project. The
mark is a button that opens a popover with the 8 colours and the 48 icons, in a closed row and an open one alike, and a
pick saves at once, as before.

## Detail
- **The owner chose this layout,** over collapsed rows alone (the pickers inside an open row) and over a picker in
  open panels.
- **`chevron-down` comes from the kubai-icons line set** (stroke 2, outline, `currentColor`), exported with the
  skill's tools as `src/icons/README.md` says. `icons.json` maps it twice: `controls.expand`, the row's toggle, and
  `controls.fold`, Home's fold (`2026-12-06-home-folds-projects-and-the-phone-filters-from-home`). `triangle-alert`,
  from the same set and exported the same way, is `controls.trust-warning`. The set is 95 icons.
- **Open rows are kept in this browser,** in `localStorage` `hive.openProjects`, a JSON list of project ids
  (`components/openProjects.ts`). Every row starts collapsed until you open it. A write keeps only the ids of the
  projects listed, so a removed project's id goes at the next toggle. A value that can't be read opens no row, and a
  storage that refuses keeps the rows open for the visit only.
- **The open part stays mounted while its row is closed** (`hidden`), so the summary follows `rulebook.updated` and a
  rulebook edit survives closing the row. Closing a row drops an open Remove question, unless the removal runs.
- **The summary** reads "No rulebook" with no file, "No rules" for a file that holds none, else "1 rule" or "N rules".
  It's empty until the rulebook's first read; a later failed read keeps the last good summary. `Rulebook` gained an `onView` prop for it.
- **The toggle** is one button across the row, in the `h2`: `aria-expanded`, `aria-controls`, named by the project's
  name through `aria-labelledby`, with the path and the summary as its description. The chevron points right while
  the row is closed and down while it's open, as Home's entries and its fold chevron turn: the owner's choice, over
  down while closed and up while open.
- **The picker** is a non-modal `role="dialog"` named "Color and icon of <project>", holding the Color and Icon
  fieldsets of native radios, one `name` per group. The mark carries `aria-haspopup="dialog"` and `aria-expanded`.
  Opening it puts the cursor on the checked colour. Esc closes it (`data-takes-escape` while open) and puts the cursor
  back on the mark; a click outside, or Tab out of it, closes it. A pick keeps it open, so a colour and an icon take
  one visit. Up and Down in the icon grid move a whole row, read from the grid's computed columns; Left, Right and the
  Color row keep the browser's radio keys, which pick at every step, as before.
- **On a phone the picker is a sheet across the width at the foot of the screen,** over the scrim, with 44px targets:
  the icons 6 across (`--project-icon-columns-touch`) and the colours 4 across (`--project-color-columns-touch`), so
  both grids stay even on a 360px screen. ☰'s sheet drops from the header; this one sits at the foot, where a thumb
  reaches it and the sticky header can't cover it.
- **The picked ring's gap is the popover's ground,** `--color-popover-bg`, no longer the panel's surface.
- **"Color", not "Colour",** in the picker's name, as in the page's legend and error lines.
- **The trust cue** is `controls.trust-warning` with the words "Trust warning", before the rulebook summary, only
  while the project has `trustWarning`; on a phone it sits under the summary, on the path's line. It's in the
  needs-you ink (`--color-needs-you-text`) the open row's warning panel uses, never the lamp's fill, so the row isn't
  lit. It's part of the toggle's description. The open row still shows the warning panel with Check again, which
  clears the cue.
