# Line icons across the page

Hive's 39 line icons now replace the restyle's drawn marks on status pills, lane steps, lane action buttons, the
Board's lane heads, the header and both ☰ menus. One `Icon` draws them, asked by hive's id (`lanes.build`), and no
component imports an SVG.

## Detail
- Follows `2026-12-01-instrument-look`, which drew those marks in CSS. Spec:
  `docs/specs/2026-12-01-line-icons-folded-into-the-restyle.md`.
- The set and its `icons.json` are copied unchanged from `hive-icons`, so a new version is a plain diff. A new or
  changed icon is made there first. Nothing from the icon skill's `work/` folder is ever copied: its tools are under
  the Kubai Icons License, which doesn't allow publishing them. Neither are `preview.html` or `build-preview.mjs`.
- `Icon` is the frontend's first `dangerouslySetInnerHTML`. The files are the repo's own, inlined at build time, and
  `icons/icons.test.ts` limits what they may hold: only path, g, defs, mask and rect; no script, style, `on…`
  attribute or href; `currentColor` or `none` outside a mask; no `.ts` or `.tsx` outside `src/icons/` importing an
  `.svg`. Each `id` and `url(#…)` gets the instance's `useId()`, so `coins.svg`'s mask is never shared.
- Rejected: `<img>` or CSS masks (can't take `currentColor`, or repeat the map); an SVG sprite (needs ids in the
  files); `vite-plugin-svgr` or `lucide-react` (a new dependency); parsing the files into React elements (grows with
  `coins.svg`'s mask).
- `data-icon` carries hive's id, for tests and the tester. It isn't an accessible name.
- Removed tokens: `--pill-mark-size`, `--pill-mark-size-shape`, `--pill-mark-triangle-width`, `--pill-mark-ring`,
  `--play-mark-width`, `--play-mark-height`. They were the restyle's own, and nothing upstream uses them.
- Build's checklist loader is static, so the chat's spark is the one pulse left. The waiting ring stays drawn.
- Done has no badge icon in the set, so its pill uses `lanes.done` (circle-check).
- A skipped lane step now reads "Mockup, skipped": the strike-through alone said nothing to a screen reader.
- Tests that pinned drawn marks were rewritten to assert icons: Badge, Button, IconButton, LaneSteps and UsageMeter's
  svg count among them.
- Two ProjectChat tests ("makes a new chat from its first Send…", "asks inline before deleting…") now `waitFor` the
  URL, with the person's OK. React Router renders a navigation in a transition, and parsing the header's icons in
  jsdom pushed that render past React's 5 ms slice, so the URL check ran before the commit. They already failed under
  load before this card.
- The checklist's check and loader take the item's text colour, as the mockup draws them, not the working green of
  the old filled circle.
- Not done: icons on tile and mini-tile lane names, Chat and Ideas on project headings (the asking hand apart),
  Settings' Theme and page titles; new or redrawn icons; new card states; an animated loader. The favicon, `HiveMark`
  and the notification image are untouched.
