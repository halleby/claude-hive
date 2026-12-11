# Ideas wait for several cards, across projects

An idea can wait for any number of cards, of any project. Start is refused until all of them are on main, and the idea
then joins Home once. **Waits for** is a list you search and tick, in all five places. Deleting a card that isn't on
main still takes its own project's waiting ideas. Another project's ideas stay, and lose only that wait. Spec:
`docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md`.

## Detail
- **It changes three calls of `2026-12-01-ideas-that-wait-for-another-card`:** the one link in `cards.waits_for`, the
  "another project" refusal in `waitPickRefusal`, and Delete taking the whole waiting chain.
- **`cards.waits` is JSON, and `waits_for` stays, read only to fill it.** The fill runs on every open, for rows whose
  `waits` is NULL: after a failed update the old version runs again, and this catches the ideas it adds. So every write
  sets `waits`, `[]` for none. Known gap: an edit the old version makes to an idea that has a `waits` already isn't
  seen. Rejected: a `card_waits` table (a join for lists of about three ids), and JSON in `waits_for` (the old version
  would read it as a missing card, and every waiting idea would turn ready).
- **A missing card in a list still always means one that landed,** because `HiveDb.deleteCards` takes a card that isn't
  on main out of every other list in the same transaction. Delete card and Remove project both go through it.
- **`deletedWith` in `packages/shared/src/waits.ts` is the one rule for Delete:** `deleteCard`, the card page, the Ideas
  page and the Board all read it. It walks from the card through its own project's ideas only. An idea that waits only
  through another project's idea is in neither group and keeps its list. `waitingChain` still crosses projects: it
  finds loops, and counts "2 more after them".
- **An idea turns ready in four ways** (a landing, an edit, a delete, a removed project), and `Hive.restartReady` is
  where each restarts `waiting_since`. Its callers name only ideas that weren't ready before, so an edit of a ready idea
  is no new wait and no second notification.
- **The planner still names only a card of its own project** (`planWaitCard`, `parkWaitTarget`), since its message lists
  only those. Park adds that card to the idea's list, where it used to replace the link.
- **The picker's Esc listens on `window` in the capture phase.** Edit's own Esc is a window listener and New idea's is
  the form's, and neither reads `data-takes-escape`, so without it Esc closed the form around an open list.
- **New idea keeps its picks when the project changes,** since they may be of any project. Before, it cleared them.
- **Phone, Andon light:** New idea's sheet takes the page's colours back through `data-page-colors`, which lacked
  `--color-row-hover` and the project mark's lightness. A tapped row turned dark. Both are in it now.
- **Verified in the browser** with the built page on port 5210, a scratch database and three throwaway repos, in Andon
  Light and Dark at 1280px and 390px: the Ideas page, Edit with the picker open, New idea, the Board in both layouts,
  the card page in Ideas, after Start and while ideas wait for it, the Delete question, and Home. Nothing scrolled
  sideways and the console had no errors. Not driven live: a landing, the notification and the product owner's first
  message, which tests cover; and the other three skins.
