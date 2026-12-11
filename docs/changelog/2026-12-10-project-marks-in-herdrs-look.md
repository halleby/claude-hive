# Project marks take herdr's look: two-tone icons, 28 colours

A project's mark is its icon in two tones of its colour, with no block behind it, as herdr draws it. The palette is
herdr's 28 colours, the same in every skin and theme, and the icons are 124 two-tone ones: herdr's 108 and hive's own
from before. Every colour and icon a project already has still works; a colour such as blue is herdr's blue now.

## Detail
- **This replaces the block and its white icon** (`2026-12-05-project-mark-and-home-headings`) and the 16 colours
  (`2026-12-06-sixteen-project-colours`). The mark's rules stay: by the project's name, never a stripe or a rail.
- **The colour is held to a lightness per theme.** Herdr's palette holds pale and dark colours, and a bare icon has to
  hold 3:1 on the page. `tokens.css`'s `[data-project-color]` rule makes `--project-mark-color` with
  `oklch(from … clamp(…))`, so a pale colour such as lavender reads darker in a light theme than its swatch. Values per
  theme were rejected: 28 colours in 8 themes.
- **A new project takes its colour in `COLOR_ORDER`** (`packages/backend/src/db/projectColor.ts`), not in palette order:
  the palette runs by hue, so two new projects in a row would look alike.
- **The old line icons went** (53 files of `svg/`, and `icons.json`'s `projects` group). An icon id the page doesn't
  know, such as one from a newer hive, draws a folder.
- **Six icons had no two-tone twin** in the set herdr draws from (`atom`, `bird`, `chart-line-up`, `hexagon`, `palette`,
  `wand-sparkles`), so they were drawn for hive.
- **The session colours (`--sc-*`) stay defined** with no role reading them, for CSS merged from upstream.
- **A rollback to an older hive** doesn't know the new keys: a project with one shows no colour and no icon there until
  you pick again.
