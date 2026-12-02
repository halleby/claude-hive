# Skins, density and card state: the sketches

Sketches from the design jam of 2026-12-02 that chose the hive's skins (`docs/changelog/2026-12-02-skins-density-and-card-state.md`).
They are directions to build from, not the built look: each skin's exact values come from the build, and `DESIGN.md`
records them then.

- **`index.html`:** the hive drawn once (Home's entries, a card in Refine with a question and its brief, the board, the
  usage meter) under switches for the skin, Light or Dark, Comfortable or Compact, how a card shows its state, and the
  Swiss skin's heading font. `?dir=`, `?theme=`, `?density=`, `?signals=` and `?head=` open it on a combination.
- **`compare.html`:** the four card-state styles side by side in Fluent calm Light, and the four heading monos for
  Swiss side by side.

## What was chosen

| | Chosen | Built from (ui-ux-pro-max catalogue) |
| --- | --- | --- |
| Fluent calm, the default skin | yes | style Fluent 2; system fonts (Segoe UI Variable, Cascadia) |
| Swiss precision | yes, headings in Geist Mono 800 | style Minimalism & Swiss; palette Developer Tool / IDE; IBM Plex Sans text |
| Hyperlegible | yes | style Accessible & Ethical; Atkinson Hyperlegible Next and Mono |
| Paper, Dense navy, Calm reader | no | E-Ink / Paper; Analytics Dashboard; Lexend + Source Sans 3 |
| Compact, app-wide | yes | Dense board's row layout, on any skin |
| Card state, a setting | Icon by title by default | also Rail and icon, Outlined pill, Pill, rail and dot |

The pages load their fonts from Google Fonts, which the hive itself never does: a built skin bundles its fonts.
