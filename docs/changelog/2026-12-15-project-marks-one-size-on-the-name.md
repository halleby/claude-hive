# Project marks: one size, readable details, centred on the name

All 124 project icons now have one optical size and centre, written into their files by
`scripts/size-project-icons.mjs`. Each mark's details read on every ground (1.5:1 or more), its ink starts at the
column's edge, and `ui/MarkSlot` puts its centre on its name's centre. Before, the pale detail tone measured
1.09–1.84:1 on Andon's grey, so half of each drawing vanished, and four places placed the mark four ways.

## Detail
- **Tones: each colour's own lightness in a band 0.08 wide per theme.** This revisits the lightness clamp of
  `2026-12-10-project-marks-in-herdrs-look`. The palette's OKLCH range (0.561 to 0.820) maps into 0.49–0.57 in light,
  0.66–0.74 in dark, and 0.72–0.80 in Andon light's graphite shell. The tint is a fixed step from the shape (+0.22,
  −0.23, −0.24) with 60% of the chroma. It replaces `color-mix(… white)`, a rule made for a white ground.
- **Measured floors** (`skins.test.ts`'s sums), on every ground a mark stands on, as shape on ground / tint on ground /
  shape on tint: light 3.54 / 1.57 / 2.25, dark 3.94 / 1.56 / 2.46, the shell on `--shell` and `--shell-2`
  4.00 / 1.58 / 2.40. The nearest two marks are indigo and violet, 0.033 apart in OKLab, in every theme. Before, they
  were 0.010 apart in light. Chrome draws the tones within 0.48/255 of the test's sums, `l` through
  `--project-mark-shape-l` included.
- **The shell has its own band** because the Projects filter opens in the header, on `--shell-2`, where the dark band's
  tint has too little contrast.
- **Rejected: one fixed lightness per tone** (the mockup's tones). Orange and rust, cyan and aqua, and indigo and violet
  would share a mark (0.007–0.019 apart). **Rejected: changing the hue or chroma** of one colour in each pair. That
  changes the palette that `tokens.css`, its tests and the picker's swatches pin. **Rejected: one tone only.** It
  changes what every icon shows.
- **Size and centre live in the files**, as one outer `<g transform="matrix(…)">` the script owns and removes before
  it measures, so a second run writes the same bytes. It draws each file in the installed Chrome through
  `playwright-core` (from `@playwright/mcp`), at 64px a unit with both tones in black. Visual size is
  `sqrt(w × h) × density^0.3`, made 11.33 of 16 units, with the ink box never past 15.5. The centre is halfway between
  the ink box's centre and the centre of mass, moved back inside 0.25–15.75. Sizes at 24px now run 14.65–17.01px
  (13.0–19.9px before). Scales match the mockup's within 0.003, offsets within 0.042. **Rejected: `getBBox()` at
  runtime** (it ignores masks, costs a layout per mark and flashes on load) and **measuring the paths in Node** (masks,
  strokes and clip paths make the sums wrong).
- **The ink edge lives in `ui/ProjectMark`**, from `icons/projectInk.json`, and not in the files. In the files it
  would put every icon off-centre in the picker's grid, which passes `ink="centre"`. **Rejected: moving each mark 1.5px
  left** (the critique's F5). The ink would still start 0.75–3px in, by icon.
- **`ui/MarkSlot`** is a box of no height on the name's baseline, raised by `--project-mark-name-centre`
  (`0.25ex + 0.25cap`, in the slot's font). Only baseline-aligned items share a baseline, so each row puts its name on
  the baseline too. A row taller than its line (a `min-height` or a stretched label) would put the line at its top: the
  card band, `CardBand`, the filter's `.pick` and the Projects rows centre the line with `padding-block:
  calc((H - 1lh) / 2)` instead. A negative `calc()` in padding clamps to 0, so it needs no `max(0px, …)`.
  `--project-mark-first-line` is retired and stays defined.
- **The Projects page keeps its mark and name in place:** the slot is 24px, not the 32px button, so `.head`'s padding
  and gap give back the 4px each side. On a phone the mark starts at the button's edge, 10px left of before.
- **Not in a slot:** the marks in tiles and lists (`CardTile`, `MiniTile`, `ForYouEntry`, `NextList`, `WaitParts`,
  `WaitsForPicker`) stay centred on their row, as the spec's open question settled. The phone's Board draws no
  project heading, so it has no slot.
- **In the filter, a wrapped name** keeps its mark on its first line, while the checkbox and Only stay centred on the
  row.
- **Four existing tests changed with the rules they pin:** `skins.test.ts` (the tone formula), `tokens.test.ts` (the
  dark block's names and the two pinned values), `HomeProjectHeading.test.tsx` (the `.mark` margin became a slot
  check), and `ProjectHeading.test.tsx` line 37 (the name now follows the mark's slot). The person gave the yes for the
  fourth in Plan.
- **What verification covered:** a seeded hive on the card's port, at 1440px and 390px, on Home, a folder's Home, the
  Board, the card band (the phone's on the title's first line), History, Ideas, Projects and the open filter. Each
  mark's centre measured 0.00px from its name's centre (the mockup's New column −0.02px). On Home, the first inked
  pixel sat on the tiles' left edge. Screenshots in four skins, light and dark, were looked at. Not covered: Compact
  density, Sessions and Tokens pages (they share `CardBand` with History), and a picker opened on the phone.
