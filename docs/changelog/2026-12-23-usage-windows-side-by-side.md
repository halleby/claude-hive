# The Usage page's windows stand side by side

On a window wider than a phone, a subscription's windows (session, week, a model's week) share a row, three to a row in
the reading column, under Plan limits and under each of Other subscriptions. Before, each took a row of its own. A phone
keeps them stacked. Ported from Martin's `62ddfed`.

## Detail
- **Left out of his version:** one Suggested subscription panel and one tips panel for several machines, since this fork
  has one machine and no suggestion; and his tighter panel padding, since every page here shares one frame.
- **`auto-fill`, not `auto-fit`:** a subscription with two windows keeps the column width of one with three.
- **Rejected:** a fixed three columns, which would squeeze the bars on a narrow desktop window.
- **Not tested by a unit test:** the wrapping itself, since jsdom has no layout. `styles/usageLayout.test.ts` pins the CSS
  as text.
