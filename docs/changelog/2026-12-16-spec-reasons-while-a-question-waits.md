# Spec's greyed reasons say to answer the spec writer while a question waits

While the spec writer's question or permission waits, Review, Review & sign off and Sign off are greyed with "Answer
the spec writer first", over every review reason. Before, the bar said "Wait for the spec writer to finish" or a review
reason, though the real blocker was your answer. Refine and Mockup already worked this way
(`2026-12-03-skins-and-the-coupon-track-on-the-card-page`).

## Detail
- **Both reasons take the words from `busyReason(input, "spec writer")`,** in `packages/shared/src/laneActions.ts`.
  `reviewReason` takes it whole. `signOffReason` takes only its pending branch: a running turn with nothing waiting
  keeps "Run the review first" and the other review reasons. `signOffReason` now takes the whole `LaneActionInput`.
- **Rejected: the pending check in `rule()`,** as Refine's `busyReason(…) ?? …` does. Spec's order would then live in
  two places.
- **A question with no running turn greys the buttons too,** such as one that outlived its turn across a restart. The
  server still accepts Review and Sign off then: `Hive.review` and `Hive.signoff` refuse only on a running turn. Refine
  and Mockup's server refuses on an open item too; this change leaves the server as it is.
- **A phone's Spec bar can now hold no buttons:** while a question waits, `LaneBar` hides greyed buttons at phone
  width, and Review, Review & sign off and Sign off are all greyed. The owner approved changing `Card.test.tsx`'s
  "each lane action shows once" loop from `getAllByRole` to `queryAllByRole`, since its "Spec with a question,
  stacked" case found no button.
- **Home shows none of the new words:** `forYouActions` offers only Pause on a question or permission entry, and a Spec
  card with an open question is always that entry.
