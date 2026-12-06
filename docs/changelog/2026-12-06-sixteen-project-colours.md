# Sixteen project colours, and the phone's icons 7 across

A project now gets one of 16 colours: the first eight, then indigo, sky, lime, rose, red, brown, mint and gold. A new
project takes the first colour no project uses, in that order, so the new eight come only after the first eight are
taken. Old rows keep their colour. The phone's picker shows the 48 icons 7 across, up from 6. The owner decided both.

## Detail
- **The owner chose 8 new hues, not 4,** red and gold included. Red sits near stopped's red, and gold near the amber
  needs-you lamp. They are project colours only: they show only in the project mark, never as a state. So DESIGN-PRINCIPLES'
  "Colour means status" still holds for states. As in `2026-12-05-project-mark-and-home-headings`, the mark is told
  apart from a lamp by its square shape, its icon, its size and its place.
- **The values, light then dark,** shared by every skin: indigo `#2f3f94` / `#5c64e8`, sky `#0a8fcc` / `#8ccdf7`, lime
  `#6b9410` / `#a9d94e`, rose `#b02655` / `#f89cae`, red `#cf3b34` / `#ef5f57` (the cockpit's `--sc-red`), brown
  `#6f4a2c` / `#a7775a`, mint `#179a8e` / `#a3ecd5`, gold `#c07b12` / `#c4934a`.
- **New primitives are hive's own `--sc-*` names,** in layer 1 of `tokens.css`, with a light and a dark value:
  `--sc-indigo`, `--sc-sky`, `--sc-lime`, `--sc-rose`, `--sc-brown`, `--sc-mint` and `--sc-gold`. The cockpit has no
  session colour for these hues. The skins share them, as they share the cockpit's eight. Rejected slate's pattern (a raw
  value in the role token, and its dark value in layer 2's dark block): `styles/tokens.test.ts` allows only slate
  there. A cockpit retune that adds an `--sc-` name for one of these hues would collide with hive's.
- **How the values were picked.** In each theme, each new colour holds 3:1 for the mark's icon under every skin's
  on-accent, with a margin, and sits as far from its neighbours as that allows (CIEDE2000). Every light skin's
  on-accent is near-white, so a light fill can't be pale: light colours sit at OKLab lightness 0.41 to 0.64, and indigo,
  rose and brown take the dark end. Every dark skin's on-accent is near-black, so dark sky, rose and mint are pale.
- **The closest pairs.** Light: gold is 10.4 from both amber and orange, the closest pair in the palette. Then
  blue/slate 12.3 (from the first eight), purple/indigo 13.1, pink/rose 13.4, green/mint 13.4. Dark: orange/gold 12.3,
  then purple/slate 13.4 (from the first eight). The first eight's closest pair was blue/slate, at 12.3.
- **The thinnest contrast** for the mark's icon: light gold 3.15:1 and light mint 3.17:1, on Andon's `#f4f5f2`. Dark
  indigo is the thinnest dark one, at 3.54:1. Before this, the lowest was light orange, at 3.80:1.
- **The desktop picker shows the colours in two rows of 8,** on the same 32px tracks and 4px gap as the 12-column icon
  grid (`--project-color-columns: 8`). Each swatch sits over an icon column, and the icon grid alone sets the picker's
  width: 454px, as before. The first eight keep the top row. Rejected one row of 16: its 572px is wider than the
  428px icon grid, so the popover would grow and the icon rows would end short of its right edge.
- **Up and Down among the colours keep the browser's radio keys** (one colour back or on), as the phone's 4-across rows
  already did. Only the icon grid moves a whole row, as `2026-12-06-projects-page-rows-with-a-mark-picker` decided.
- **The phone's icons are 7 across** (`--project-icon-columns-touch: 7`). Seven 44px targets and their gaps need 332px.
  The sheet gives 348px at a 390px screen and 333px at 375px. 48 icons in rows of 7 leave the last row one short.
- **Known gap, kept by the owner: a 360px phone.** The sheet gives the icon grid 318px there. Every icon still shows,
  but the seventh column runs 14px past the grid into the sheet's right padding, and the sheet scrolls 2px sideways.
  The owner kept 7 columns over a tighter sheet edge and over 6 columns, the count
  `2026-12-06-projects-page-rows-with-a-mark-picker` chose so the grid fitted 360px.
- **The phone's colours stay 4 across** (`--project-color-columns-touch: 4`), now in 4 rows.
- **Checked by eye** on a scratch Vite server with fixtures, no hive: the picker open in all four skins, Light and Dark,
  at 1440px; the phone sheet in Andon Light and Dark at 390px, 375px and 360px; and the 16 marks at all three sizes on
  the page's ground and on a pane, in all four skins and both themes. Each hue read apart from its neighbours. Light
  gold is the one to watch: beside orange and amber it reads as its own ochre, but alone at the 16px size it is the
  easiest to mistake.
- **Not checked:** colour-vision deficiency, and a real phone.
- **An older hive recolours the new eight.** Its colour backfill, which runs at every start, gives a key it doesn't
  know one of the old eight, for good. So a rollback after this change (Restart and update goes back to the old
  version when the new one doesn't start), or an older checkout on the same `hive.db`, turns an indigo or gold
  project into an old colour. Found by the commit-time review; it can't be fixed here, since the old code does it.
