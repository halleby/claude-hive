# Small headings, the project mark and side rails follow the design rules again

A design review of all pages in the four skins, light and dark. Sub-headings no longer keep the browser's own margins, the
project mark stands on a card title's first line on a phone, errors and the Delete question have no side rail, and Home's
titles keep room to be read in a window between 60rem and 72rem. The full log is `docs/reviews/2026-12-23-design.md`.

## Detail

- **The mark under the title came from Chrome, not from `MarkSlot`.** Newer Chrome gives an inline button that clips its
  lines (`-webkit-line-clamp`) the baseline of its bottom edge. `CardTitle`'s button is a block now. Another name that clips
  its lines beside a `MarkSlot` needs the same.
- **`global.css` resets `h4` to `h6` too.** A panel that sets its own gap (Settings, Home's offers on a phone) also drops
  its `h2`'s margin, or the space under the head doubles.
- **The side rails were leftovers.** `2026-12-03-skins-and-the-coupon-track-on-the-card-page` had dropped them, but five
  stayed: Delete, Keep it after all, the lane switches, Ship and Try it. The neutral rail on a Check bug stays.
- **Between 60rem and 72rem** Home's In progress column is 20rem and the action column at most 14rem, so a long button
  wraps onto two lines.
- **Left as it is:** the grip that moves a project on Home is 16px wide, under the 24px rule, since the gutter it stands in
  is no wider. In Refine, Pause can take a second row in Fluent calm, Swiss precision and Hyperlegible at 1440px.
