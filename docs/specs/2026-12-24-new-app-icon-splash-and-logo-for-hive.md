# New app icon, splash and logo for hive

The hive's icon moves into the Clau family's grammar: a Borealis tile in Honey (`#a16207`), lighter at its top-left,
with the superellipse corner, and the comb's three cells in bold white, the top cell frosted. One script draws every
icon file from one symbol source, with the Clau kit's own numbers. The phone app's splash tries the "CLAUDE HIVE"
wordmark through a splash-only icon, and falls back to the Honey tile alone. The header's mark and the activity
line's logo draw the same comb in the skin's tokens. The approved look is
`docs/mockups/new-app-icon-splash-and-logo-for-hive-f5aa3e/index.html`, its Comb on Honey.

## Outcome

**What you get:**

- The comb on a Honey tile, in the Clau grammar: in the phone's drawer, the browser tab, the Windows toast's head,
  macOS notifications, the Android notification, and as a 192 px tile for Nova.
- The phone app's splash: "CLAUDE HIVE" on the page's light ground, "HIVE" in Honey, where Chrome picks the
  wordmark. Elsewhere the Honey tile alone, on the same ground.
- The header's mark, the activity line's logo, the restart box and the Pair page draw the new comb in the skin's
  tokens. The header's "Claude Hive" keeps the skin's face and ink.
- `scripts/hive-icons.py` redraws every icon file from one symbol source.

**How to verify:**

- Open the card's app in Andon light, Andon dark and Fluent calm (Settings' Look). The header's mark is three solid
  cells in one colour: light ink in both Andon themes, the skin's blue in Fluent calm. The top cell is fainter at its
  top. "Claude Hive" beside it keeps its face and ink. Checked by: the tester.
- Open `/favicon.svg` on the card's app, and Settings' notification texts. Each shows the Honey tile with the white
  comb and the superellipse corner, as the mockup's Comb on Honey tile. Checked by: the tester.
- Read the PNGs in Design's file table. Each has the size the table gives and shows what its row says. Checked by:
  the tester.
- The two images inlined in `sw.js` are the PNGs byte for byte. The manifest lists the icons and `#e9eae6`.
  `HiveMark`'s cells are the symbol source's. `pwa.test.ts` and `HiveMark.test.tsx` prove it. Checked by: a test.
- The activity line's cells light in turn. With reduced motion the logo stands still at full strength.
  `ActivityLine.test.tsx` proves it. Checked by: a test.
- After the landing and the hive's restart, open the phone app and accept Chrome's icon update. The drawer shows the
  Honey tile. The splash shows "CLAUDE HIVE" or the Honey tile alone, on a light ground with no name under it. Set
  the phone to dark theme and open the app again. Note whether "CLAUDE" reads on the dark splash. A notification's
  status bar shows the comb. Checked by: you.
- Set `hive-icon-192.png` as the hive's custom icon in Nova. It stands among the Clau tiles with the same corner and
  the same lift at its top-left. Checked by: you.

## The result

- **What:** The app: a new icon, splash and header mark for the hive
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Comb on Honey** (new). The three cells, redrawn on Borealis' 192 grid, on `#a16207`. The top cell, today's
  accent, is the one frosted part. You picked both: Honey in Mockup, the Comb on 2026-12-24 over the bee, the skep
  and the board. Ember is out: Clauffee's tile is the same `#c2410c`.
- **The kit's numbers, copied** (reuses). The tile follows `clau-appkit/scripts/brand_assets.py`: the 192 grid, a
  superellipse corner over 29% of each edge with exponent 2.9, top-left +0.045 lightness and +0.05 saturation,
  bottom-right −0.01 saturation, frost from 50% to 88% white. The hive copies the numbers; the kit stays as it is.
- **One generator, run by hand, in Python** (diverges). `scripts/hive-icons.py` runs through `uv` with Pillow and
  resvg-py, as the kit does. It writes every raster, `favicon.svg` and the two constants in `sw.js`. The repo's other
  scripts are Node. Python reuses the kit's raster path, so the Nova tile matches the Clau tiles' pixels. No build
  step and no package dependency.
- **`hive-icon-192.png` is the Nova tile** (extends). It is what the kit's `--borealis-png` writes: the tile at 192 px,
  transparent outside its corner. The same file serves the manifest, the notification's large icon and Nova. No
  second copy drifts from it.
- **The wordmark through a splash-only icon** (new). Chrome on Android 12 and later shows only the splash icon on
  `background_color`, with no name. So a 1024 px wordmark icon joins the manifest, sized for Chrome's splash pick and
  never its launcher pick. Where Chrome picks the 512 px tile instead, the splash shows the tile alone. You chose
  this over the tile alone on 2026-12-24.
- **The splash ground is Andon's page ground** (diverges). `background_color` and `theme_color` move from `#eef1f5`,
  the Instrument look's ground, to `#e9eae6`, Andon light's `--plane`. The splash then hands over to the page with no
  change of ground.
- **The mark in one token** (extends). `HiveMark` draws the whole comb in `--color-logo`, now `var(--accent)`, and
  `var(--on-shell)` in Andon's shell. `--color-logo-accent` goes. The frost's two strengths are tokens, set on the
  gradient's stops by CSS.
- **The symbol source is checked against the mark** (extends). `scripts/hive-icons/symbol.svg` holds the comb.
  `HiveMark.tsx` writes its points out as literals, as today, and a test fails when the two differ.

## Goals

- The hive's icon reads as one of the Clau apps among them on the phone.
- The splash says "CLAUDE HIVE", as the Clau apps' splashes say their names, where Chrome allows it.
- Every place that shows the hive's icon shows the same drawing.

## Non-goals

- A dark splash: the manifest's `background_color` is one colour.
- The wordmark in the page's header: an amber word there can read as the needs-you lamp.
- Changes in `clau-apps` or the kit.
- Setting the custom icon in Nova: you do that by hand on the phone.
- Project marks, the line icons and the skins' tokens.

## Design

### The comb

`scripts/hive-icons/symbol.svg` is the one source of the drawing, in the kit's launcher SVG format: white on the 192
grid, with a `frost` gradient (`y1="41"`, `y2="151"`, stop opacity .5 to .88). It holds three hexagons, pointy side
up, of radius 24.5, with an 8 wide round-joined stroke: the top cell at (96, 69.8) in the frost, and the left and
right cells at (65.75, 122.2) and (126.25, 122.2) in solid white. These are the mockup's `SYMBOLS[0]` in `app.js`.

### The files

`scripts/hive-icons.py` writes each of these. It takes `#a16207`, the ink `#1f1f1c` (the kit's `LightNeutrals.ink`)
and `#e9eae6` as constants at its top. Each raster renders at 4× and shrinks with LANCZOS, as the kit's
`build_borealis_tile` does.

| File | What it shows | Size |
| --- | --- | --- |
| `packages/frontend/public/favicon.svg` | The tile: superellipse path, diagonal gradient, the comb inline | viewBox 192 |
| `public/hive-icon-192.png` | The tile, transparent outside its corner; also the Nova tile | 192 × 192 |
| `public/hive-icon-512.png` | The same tile | 512 × 512 |
| `public/hive-icon-maskable-512.png` | Honey to the edges; the 192 grid spans the middle 72/83 | 512 × 512 |
| `public/hive-badge-96.png` | The comb alone in white, its frost as alpha, in the middle 80 px | 96 × 96 |
| `public/hive-splash-1024.png` | The wordmark on transparent, its diagonal within 60% of the width | 1024 × 1024 |
| `packages/backend/assets/hive-icon.png` | The tile, for macOS notifications and the Windows toast's head | 256 × 256 |

- **The maskable icon.** Chrome sets a maskable icon into Android's adaptive icon at 83dp of the 108dp canvas
  (`webapk_adaptive_icon_size`, `components/webapps/browser/android/java/res/values/dimens.xml`). The launcher shows
  the middle 72dp. So the gradient and the comb's grid span the middle 72/83 of the image, and the gradient holds
  its end colours beyond, as the kit's `tile_gradient` does.
- **The badge.** Android draws a status bar icon in a 24dp box with a 20dp live area, so the comb's bounds fill the
  middle 80 px.
- **The wordmark.** "CLAUDE HIVE" in Manrope at 800, as the kit's `build_wordmark` sets it: "CLAUDE" in `#1f1f1c`,
  a word space, "HIVE" in `#a16207`. Android shows the middle two thirds of an adaptive icon's layer through the
  phone's mask, so the word's diagonal stays within 60% of the width. The font is
  `scripts/hive-icons/manrope.ttf`, a copy of the kit's `clau_manrope.ttf`, with its `OFL.txt`.
- **`sw.js`.** The script rewrites the `const ICON` and `const BADGE` lines with the new PNGs' bytes in base64. It
  changes no other line. `pwa.test.ts` already fails when the two differ.
- **The manifest.** `background_color` and `theme_color` become `#e9eae6`. `icons` keeps its three entries and adds
  `{ "src": "/hive-splash-1024.png", "sizes": "1024x1024", "type": "image/png", "purpose": "any maskable" }`.

The file names stay, so `index.html`, `TextsPanel`, the notifier and the worker change no path. The tile's colours are
fixed in the files, as `DESIGN-PRINCIPLES.md` already says of the icon files.

### The splash on the phone

Chromium's WebAPK shell, read on 2026-12-24, sets the Android 12+ splash in `res/values-v31/styles.xml`:
`windowSplashScreenBackground` is the background colour, and `windowSplashScreenAnimatedIcon` is the splash icon.
`SplashUtilsForS.java` then draws its own copy, "the main difference being that there is no app title". It wraps the
icon in an `AdaptiveIconDrawable` on that colour. The phone runs Android 17, so the brief's fallback, the tile with
Chrome's "Claude Hive" under it, can't show. The fallback is the tile alone.

A WebAPK carries a launcher icon and a splash icon, each picked from the manifest by Blink's
`ManifestIconSelector::FindBestMatchingIcon`. The rule: an exact size wins, then the smallest larger icon, then the
largest smaller one. The launcher's ideal is 48dp, or 83dp for a maskable icon: at most 332 px on a 4× phone. So it
takes the 192 or 512 px tile, never the 1024. The splash's ideal size is its own (`WebappsIconUtils`, not read).
Above 512 px, Chrome picks the wordmark; at or below, the 512 px tile. Either way the launcher keeps the tile, and
the splash shows the wordmark or the tile on `#e9eae6`.

In dark theme, `res/values-night-v31/styles.xml` sets `windowSplashScreenBackground` to
`@color/dark_background_color_non_empty`, and `SplashUtilsForS.java` takes the same colour. The manifest sets no dark
colour, and Google's WebAPK server fills it in with a value Chromium's source doesn't show. On a dark ground,
"CLAUDE" in `#1f1f1c` may not read. The tile reads on any ground. You kept the kit's wordmark on 2026-12-24, with a
check in dark theme after the landing.

### The mark in the page

- **`HiveMark`** (`components/HiveMark.tsx`) keeps its export and its place in `Header`, `RestartingScreen` and `Pair`.
  It draws the three cells on `viewBox="0 0 192 192"`, stroke 8, round joins. The top cell's fill and its 8 wide
  stroke carry one even frost, with no stronger band where they overlap, as the mask in `symbol.svg` draws it. So
  the top polygon, filled and stroked, is a `mask` over a rect painted with a `linearGradient` in user space from
  y 41 to 151. The mask's and the gradient's ids come from `useId()`, so two marks on one page don't share them. Two
  stop classes set `stop-color: var(--color-logo)` and `stop-opacity` from the new tokens `--logo-frost-top` (0.5)
  and `--logo-frost-bottom` (0.88). The two lower cells fill and stroke in `--color-logo`.
- **`HIVE_CELLS`** keeps its name and its order: top, left, right. Each entry has `points` and `frost: boolean` in
  place of `accent`.
- **Tokens** (`styles/tokens.css`). `--color-logo` becomes `var(--accent)`, and `var(--on-shell)` in Andon light's
  shell. `--color-logo-accent` goes from both blocks. Andon's accent is its ink, so Andon's mark keeps today's colour.
  Fluent calm and Hyperlegible take their blue. `--logo-size` stays 20px.
- **The activity line's logo** (`components/ActivityLine.tsx`) draws `HIVE_CELLS` with `HiveMark`'s paint: the frost
  and the solid fill in `--color-logo`. The `cell-turn` keyframes, the delays and `data-still` stay. The top cell
  keeps its frost while it lights: one even frost over its fill and stroke, through the same mask as `HiveMark`'s.

### Docs

- `DESIGN-PRINCIPLES.md`: the icon-files bullet lists the new files and the script. The header's mark is "the comb in
  `--color-logo`, its top cell frosted". `loadedDocs.test.ts` holds the loaded docs under 140,000 characters.
- `DESIGN.md`: a new section on the hive's icon: the tile's numbers, Honey, the files and the mark's tokens.
- `docs/architecture/project-structure.md` (`assets/`, `public/`, `scripts/`) and `docs/architecture/frontend.md`
  (`HIVE_CELLS`) follow.
- A changelog entry, `docs/changelog/<date>-hive-icon-in-the-clau-family.md`. Its Detail says what Try it couldn't
  check: the phone's splash pick, the maskable scale, and the Windows icon cache.

### Tests that change

These pin today's drawing, so their expected values move to the new one: `HiveMark.test.tsx` (points, viewBox,
stroke, classes, tokens), `ActivityLine.test.tsx` (the cells' paint), `styles/tokens.test.ts` (the two logo tokens)
and `pwa.test.ts` (`background_color` and the icon list). You said yes to these four on 2026-12-24. No test is
skipped or loosened. `HiveMark.test.tsx` adds the check against `symbol.svg`.

### After the landing

The phone can't open the card's app, so the phone checks wait for the landing and the hive's restart. Chrome compares
the manifest's icons on a launch, at most once per update interval. A new launcher icon brings its "app icon
updated" dialog (`WebApkUpdateManager.java`). After a yes, the update installs in a 1 to 23 h window while the phone
charges on Wi-Fi. A reinstall from Chrome is faster.

## Open questions

- **Q:** Does Chrome's splash pick on the phone exceed 512 px, so that the wordmark shows? **Default:** unknown until
  the phone updates. The tile alone is the fallback, and nothing else changes.
- **Q:** Does "CLAUDE" read on the dark splash, whose ground Google's WebAPK server sets? **Default:** a follow-up
  removes `hive-splash-1024.png` from the manifest if it doesn't, and the splash shows the tile alone.
- **Q:** Does Windows show the old toast icon from its cache, since `IconUri`'s path stays the same? **Default:**
  assume not. If it does, a follow-up names the PNG with a version.

## Alternatives considered

- **The wordmark as a boot screen in the page.** A second splash after Chrome's, which no Clau app has. Rejected.
- **One manifest with only the tile.** Safe, but gives up the wordmark that Chrome may well show. Kept as the
  fallback, not the plan. Offered again for the dark splash on 2026-12-24, and rejected.
- **The whole wordmark in Honey,** to read on a light and a dark splash. It departs from the kit's ink and primary.
  Rejected on 2026-12-24: you kept the kit's wordmark, with a check in dark theme.
- **Render with Node and headless Chromium.** No Python, but a raster path other than the kit's, so the Nova tile
  could differ from the Clau tiles by a few pixels. Rejected.
- **A separate `hive-borealis-192.png`.** The same pixels as `hive-icon-192.png`, in two files. Rejected.
- **Keep `#eef1f5`.** The Instrument look's ground, gone from the page since the skins landed. Rejected.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead writes `scripts/hive-icons/symbol.svg` first. Then, in parallel: a
  subagent builds `scripts/hive-icons.py`, its font, every file in the table, the manifest and the two `sw.js` lines,
  done when `pwa.test.ts` passes. The lead builds `HiveMark`, `ActivityLine`, the tokens, the four test files and the
  docs.
- **Opus 5.5 lead, Sonnet 5.5 for the generator.** The generator transcribes the kit's settled maths. The mark needs
  judgement on tokens, ids and the frost in CSS.
