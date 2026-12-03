# A route can leave out Plan, Check and Try it

The product owner's route now also says which of Plan, Check and Try it a card can leave out, each with a reason. You switch each on or off in Refine, and can only put one back in Spec until the first sign-off. The card moves on past a left-out lane.
Spec, the blind review, Build, Ship and Land on main stay on every card. This extends `2026-12-03-size-and-route`, and answers `docs/CONCEPT.md` Open Question 1 for Mockup, Plan, Check and Try it.
Built to `docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md`, Amendment 1.

## Detail
- **Rejected: leaving out Try it alone.** You chose any lane that doesn't fit the card, picked at the same point as Mockup.
- **Rejected: deciding it when Check passes,** or the hive following the recommendation by itself. You still pick, and the hive never chooses for you.
- **Rejected: Move on to Ship on a card that left out Try it.** Move on means "on to Try it as built", so it goes to Try it and takes Try it out of `skip` (`tryItBack`). Ship's Back to Try it does the same, so a Send back's amendment comes back to Try it.
- **Rejected: a changed recommendation resetting all three switches.** `flipped` keeps the lanes you changed, and `routeAfterSizing()` touches only lanes whose recommendation changed and that aren't in it.
- **Rejected: the route fixed at Good, or switches live both ways until sign-off.** You flip freely in Refine. In Spec you can only put a lane back (Put back), never leave one out. After the first sign-off the route is fixed, an amendment's and a full revision's included (409).
- **Routes stored before Amendment 1** have no `recommended`, `skip` or `flipped` and leave nothing out.
- **The lane strip strikes coming left-out lanes through too,** not only passed ones (`skippedLanes()` with `CardDetail.visited`, and `LaneSteps`).
- **A left-out Check closes the keeper's sent fixes as `fixed` without anyone verifying them,** with a note saying so. When spec issues are open the card still enters Check for the spec keeper's batch only, a visit History lists. Retry and restart recovery start that batch (`keeperOnlyCheck`, `offerCheckWayOn`), never a reviewer.
- **Put back works only until the first sign-off** (`signedOffBefore`, no `spec` event).
- **With Plan out,** sign-off goes to Build and every developer message says there's no plan (`NO_PLAN`).
