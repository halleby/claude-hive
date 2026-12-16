# Slim bar on Home's In progress column

On the desktop, each mini tile in Home's In progress column now draws the slim bar, as the phone does. The line above
the bar says the lane and the state in words, "Build · Working", since the bar has no icons. With Pill ticked in Card
state, the pill says the state and the line says the lane alone.

## Detail
- Extends `2026-12-11-slim-bar-on-the-phones-home`: `MiniTile` now passes `slim` at every width. No `LaneSteps` code
  or CSS changed, since the slim bar already drew its lamp, Lit track off and a left-out lane as a gap.
- **The hand and the loader leave the desktop mini tile's stub.** There Lit track shows the state by the lamp for needs
  you and by the line's word. The Board's tiles and Home's entries keep the ten stubs with their icons.
- **The phone keeps the lane alone** over the bar: its By status headings already say the state, and By project says
  "Paused since".
- The state's word is a span whose own text is " · Working", dot included, so the Pill rule in `MiniTile.module.css`
  hides both. Screen readers hear nothing new: the link's `aria-label` already says the state, and the strip stays
  `aria-hidden`.
- `cardStateMarks.test.tsx`'s mini tile test no longer expects the loader in the own stub. It checks that the stub has
  no icon and that the line says "Build · Working". The spec's sign-off was the yes for that change.
- CONCEPT.md and DESIGN-PRINCIPLES.md got one short line each, to stay near the 140k limit on CLAUDE.md and its loaded
  docs. `2026-12-14-folders-first-on-home` had already taken them to 140,188 characters; with this card they hold
  140,383. `docs/CLAUDE_TODO.md` holds the follow-up. Counted in UTF-8 bytes, as `wc -c` does, they read more, since
  "·" and the quotes are two or three bytes. CONCEPT.md's Board passage no longer says mini tiles show the ten stubs.
