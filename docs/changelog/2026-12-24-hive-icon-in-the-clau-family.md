# The hive's icon in the Clau family

The hive's icon is now the comb on a Honey tile (`#a16207`) in the Clau kit's grammar, so it stands among the Clau
apps on the phone. `scripts/hive-icons.py` draws every icon file from one symbol source, `scripts/hive-icons/symbol.svg`.
The phone app's splash tries the "CLAUDE HIVE" wordmark on Andon light's ground. The header's mark and the activity
line's logo draw the same comb in one token, `--color-logo`, the skin's accent. This replaces the orange tile of
`2026-11-30-hive-icon`. Spec: `docs/specs/2026-12-24-new-app-icon-splash-and-logo-for-hive.md`.

## Detail
- The generator is Python, run by hand with `uv run scripts/hive-icons.py` (Pillow and resvg-py, in its PEP 723
  header), where the repo's other scripts are Node. It reuses the kit's raster path, so the 192 px tile, which is also
  the Nova launcher tile, matches the Clau tiles' pixels. No build step and no package dependency. A second run writes
  the same bytes.
- Copied from `clau-appkit/scripts/brand_assets.py`, and the kit stays as it is: the 192 grid, the superellipse corner
  over 29% of each edge with exponent 2.9, the top-left +0.045 lightness and +0.05 saturation, the bottom-right −0.01
  saturation, the frost from 50% to 88% white, the 4× render with its LANCZOS shrink, and Manrope 800 for the
  wordmark. `scripts/hive-icons/manrope.ttf` is a copy of the kit's `clau_manrope.ttf`, with its `OFL.txt`. A change
  to the kit's numbers doesn't reach the hive by itself.
- `HIVE_CELLS` in `HiveMark.tsx` writes the comb's points out as literals; `HiveMark.test.tsx` reads `symbol.svg` and
  fails when the two differ. The top cell is a rect painted by a gradient through a mask of the polygon, filled and
  stroked, so its frost is one even frost with no stronger band where fill and stroke overlap. The mask's and the
  gradient's ids come from `useId()`.
- `--color-logo-accent` is gone. `--color-logo` is `var(--accent)`, so Andon keeps its ink, and Fluent calm and
  Hyperlegible take their blue. Andon light's shell sets `--color-logo: var(--on-shell)` itself: the `:root` value
  resolves before the shell's own `--color-text` applies.
- The manifest's `background_color` and `theme_color` moved from `#eef1f5`, the Instrument look's ground, to
  `#e9eae6`, Andon light's `--plane`. `hive-splash-1024.png` is a fourth icon, `"any maskable"`, sized for Chrome's
  splash pick and never its launcher pick (48dp, or 83dp maskable: at most 332 px on a 4× phone).
- Rejected: a boot screen with the wordmark in the page, which no Clau app has; one manifest with only the tile, kept
  as the fallback; the whole wordmark in Honey, so it reads on a dark splash, which departs from the kit; rendering
  with Node and headless Chromium, a raster path other than the kit's; a separate `hive-borealis-192.png`, the same
  pixels in two files; keeping `#eef1f5`.
- Not checked in Build or Try it, since the phone can't open the card's app: whether Chrome's splash pick exceeds
  512 px, so the wordmark shows, or takes the 512 px tile; the maskable icon's scale in the launcher's mask; whether
  "CLAUDE" in `#1f1f1c` reads on the dark splash, whose ground Google's WebAPK server sets; and whether Windows shows
  the old toast icon from its cache, since `hive-icon.png` keeps its path. A follow-up removes the splash icon from
  the manifest if "CLAUDE" doesn't read in dark theme, or names the PNG with a version if Windows keeps the old icon.
