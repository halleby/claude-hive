# Card state's fifth tick is Project mark, not Project dot

Settings' Card state now ticks Project mark where the ticks card had Project dot. Ticked, a Home entry and a phone's
By status mini tile show the project mark, the project's icon on a block of its colour, by the project's name. The dot
is gone everywhere, as `2026-12-05-project-mark-and-home-headings` says. The owner decided this when the two cards
landed together, by hand.

## Detail
- Revisits `2026-12-05-card-state-marks-you-mix`, which named the tick Project dot, and
  `2026-12-05-project-mark-and-home-headings`, which showed a card's mark only under the "Pill, rail and icon" state.
- The token in `<html data-card-marks>` and `hive.cardMarks` is `project`, the name the headings card gave the mark's
  own `data-card-mark`; `global.css` hides `[data-card-mark="project"]` unless `[data-card-marks~="project"]`. The
  ticks card's `dot` token never reached main, so no browser holds it; a stored `dot` would read as unknown and drop out.
- The old pick `pill` ("Pill, rail and icon" since the headings card) carries over as Rail, Pill (Filled) and Project
  mark: the look that pick drew.
- Project mark says the project, not the state, so the ticks card's rules hold for it as for the dot: it never counts as
  the one state mark that stays ticked, and Project mark alone is refused (Lit track is added).
- Lit track, Icon by title, Rail and Pill (Outlined or Filled) are unchanged.
- Not changed: the ticks card's spec, `docs/specs/2026-12-05-card-state-as-ticks-you-mix.md`, still says Project dot.
