# Hive in the cockpit's Instrument look

Every page now wears claude-code-cockpit v0.60.0's Instrument system, in Light and Dark, so the two tools read as
one: navy-graphite and cool-white surfaces on hairlines, one blue accent, system fonts, status pills with drawn marks
and status rails. `tokens.css` holds the cockpit's primitives under their own names and hive's role names on top, and
`.interface-design/system.md` records the system for bringing upstream UI back to it after a merge.

## Detail
- Spec: `docs/specs/2026-12-01-restyle-hive-fully-in-the-cockpit-s-inst.md`; mockup:
  `docs/mockups/restyle-hive-in-the-cockpit-s-instrument-7c0b1a/`.
- Extends `2026-11-26-css-design-tokens`: no hive token was renamed or removed, so upstream CSS still resolves. Only
  `tokens.css` reads a primitive; `styles/rules.test.ts` now refuses a primitive read elsewhere (names taken from the
  block after the `Layer 1` marker comment), `text-transform: uppercase`, and any letter-spacing but `0`/`normal`.
- Reverses Amendment 1 of `2026-11-30-dark-theme`: Dark's highlights are the accent blue again, not grays and soft
  white. Accent text everywhere goes through `--color-accent-text` (the accent 70% with ink), since the raw accent
  falls to 3.91:1 on surface-3 in Dark. `--color-recommended`, `--decoration-link`, `--color-selected-*` and
  `--color-control-accent` no longer differ by theme. Also reverses its bundled fonts: Fontsource is uninstalled, and
  `--font-ui`/`--font-mono` take the cockpit's Segoe UI Variable Text / Cascadia Mono stacks.
- Reverses the stripes of `2026-11-28-project-colors`: a project's colour is only a 7px dot by its name. Tiles, mini
  tiles and Home entries carry a rail in their state's colour instead; `CardTile`'s and `MiniTile`'s `projectColor`
  prop is optional and unused.
- Status tints, inks and borders are `color-mix()`es of one colour each (14% / 70% with ink / 55%); Dark's done text
  is a 60% mix. Needs Chrome/Edge 111+, Safari 16.2+ or Firefox 113+.
- New shared pieces: `ui/Segmented` (Button selects on `data-segmented`, so callers keep `aria-pressed`: selected
  inside a group, picked when alone), `ui/IconButton` with `MenuIcon`, `ButtonLink`, Button's `danger`, `size="sm"`,
  `recommended` and `asking`, Badge's `size="sm"` and `markOnly`, Chip's `tone="accent"`, PendingCard's
  `placement="entry"`. `global.css` maps `data-state` to `--state-*` as it maps `data-project-color`, and
  `data-pulse` runs one shared pulse on the marks of work under way (a working session's spark and Build's checklist
  in-progress mark), which `prefers-reduced-motion` stops. The Usage page's spinner is kept from main.
- A stuck card's Home entry stays needs-you, like its tile and mini tile: nothing shows Stopped until that state
  exists. The mockup's red "Build · stuck" entry wasn't taken; for a while the build drew it red, and the spec keeper
  judged that code wrong.
- `styles/rules.test.ts` also refuses any `px` in a stylesheet but `tokens.css`, except the visually hidden pattern's
  `width: 1px` and `height: 1px`. The folds' head and chevron, the checklist's check (worked out from `--tick-size`),
  Settings' ▶, the Board's phase rule, the feed's rules (2px and 3px on main) and the link underline's offset now
  have size tokens.
- Board's Compact is a `ui/Switch` now, as the mockup draws it, so its role is `switch` instead of a pressed button.
- In Try it, Ship and Done, Check, Build and Plan stay open panels; the mockup's closed folds weren't taken.
- Rejected: restyling through tokens alone (can't draw marks, rails, dots or sentence case); renaming hive's tokens to
  the cockpit's (upstream CSS would resolve to nothing); precomputed tint pairs per theme (they double the colour
  tokens and drift); bundling Segoe UI and Cascadia Mono (not ours to redistribute); the mockup's
  `:root:not([data-theme=dark])` menu selectors (popover role tokens instead); Astryx.
- The favicon and the notification image keep their fixed orange, so the tab icon and the header's blue mark differ.
- The link rules in `global.css` are `:where(a)` and `:where(a:hover)`, with no specificity. A bare `a:hover` (0,1,1)
  outranked `.button` and every row class, so in Check round 1 hovered ButtonLinks and the Role prompts, Sessions and
  project chat rows turned accent and underlined. `ui/Button.test.tsx` fails on a bare `a:hover`. Headless Chromium in
  the checks doesn't advance CSS transitions, so a hover background reads as its start value until the transition is
  finished by hand.
- Contrast, measured with a DOM script on 22 pages in both themes: every text holds 4.5:1 once placeholders take
  `--color-text-muted` (global `::placeholder`; the browser's own gray measured 4.07:1) and Settings' note in the
  amber reach panel takes ink-2. While a `/usage` read has failed, the Usage page greys its last numbers by colour, in
  muted ink, as the cockpit dims a stale gauge: the `opacity: 0.55` it had before dropped them to 2.6–4.1:1 in Dark,
  and the spec keeper judged that code wrong. `Usage.test.tsx` fails on an opacity on a stale block.
- Try it's test guide and run-once, merged from main mid-build, were brought to the system: Pass and Fail are a
  segmented pair with a drawn check and cross from `data-kind`, so their names are "Pass" and "Fail" without ✓ and ✗.
  The line a Fail writes into the feedback box still starts with ✗, since a text box can't hold a drawn mark. The
  run-once's pill is small like the servers', and a chat code block's Copy wrapper takes the code-block fill.
- Not covered by verification: switching Windows' own app mode under Match system (left to Try it; Match system was
  checked with emulated `prefers-color-scheme`); contrast was measured in Chromium only; macOS's SF fallback was not
  seen.
