# Every coupon track strikes through the lanes a card's route leaves out

A tile's, a mini tile's and a Home entry's track now strike through Plan, Check and Try it when the card's route
leaves them out, as the card page's track does. One rule, shared `skippedLanes`, covers both a skipped Mockup
(`coupon-track-on-tiles-and-home`) and a route's left-out lanes (`route-leaves-out-lanes`), and both the card page and
`CardSummary.skipped` use it.

## Detail
- The two came together when the skins redesign and "Size each card and recommend its route" landed by hand on the
  same day: each had its own copy of the rule, the skins' in `packages/shared/src/skippedLanes.ts`, the card's in
  `packages/frontend/src/components/skippedLanes.ts`, which now only re-exports the shared one.
- `cardSummary()` takes the card's visited lanes, so a Check the spec keeper entered alone reads as a past lane on a
  tile, as on the card page. The Hive reads the visits only for a card whose route leaves a lane out
  (`visitedForSkip`), so the board reads none for most cards. Rejected: filling `skipped` without the visits, which
  would strike a keeper-only Check on a tile while the card page shows it as past.
- The miniature draws a left-out lane still to come as a dashed stub too, not only one behind the card.
