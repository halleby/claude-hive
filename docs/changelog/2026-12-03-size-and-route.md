# Cards are sized, with a recommended route, and the hive records when they wait for you

The product owner now sizes every card (minor, small, medium, large or complex) and recommends Mockup or skip to Spec before the brief is first ready. Good lists that route first, marked "(Recommended)". You still pick.
The planner can change the size after reading the code, and every change is kept.
The hive now records when a card waits for you, so History splits each lane's time into Claude working and waiting for you, and sets the card beside what landed cards of its size took. Hovering the size chip by the title shows the same figures.
Built to `docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md`. It answers `docs/CONCEPT.md` Open Question 1 for Mockup only.

## Detail
- **Rejected: size and route as fields in `write_brief`.** Every brief call would carry nullable fields until the first answers, the brief would mix what to build with how big it is, and the planner's change would need a second source of truth. `size_card` is its own tool, and `set_status: ready` isn't recorded on an unsized Refine card.
- **Rejected: waiting for you as the stay minus turn time.** It would count limit waits, the Land on main queue and questions open mid-turn under the wrong heading. `needs_you_spans` is written where `waiting_since` already changes.
- **Rejected: storing a card's totals when it lands.** History and the stats would compute the same numbers in two places that could drift apart. A Done card's rows never change, so `Hive.sizeStats()` keeps them in memory (`sizeFigures`).
- **Rejected: the planner sizing a card that reaches Plan unsized.** The product owner must size before its first `ready`, so the planner only changes sizes. An unsized card stays unsized, and the planner's message asks for null.
- **Rejected: a separate median for each time.** With few landed cards the stay, worked and waited could come from three different cards and contradict each other. The times are the one landed card with the median stay (the lower middle on an even count); only tokens have their own median.
- **Known gap: a turn cut off by a restart ends when the hive starts again,** so the downtime counts as Claude worked. Limit waits, the Land on main queue and the hive down while a card was working count as neither worked nor waited.
- **Not backfilled:** sizes and spans start with this change. A visit that came in before `needsYouSince` says "Not recorded", never 0, and a card with any unrecorded visit has no worked or waited total and doesn't count in the expected figures. Cards from before have no size.
- **A span open across a restart keeps counting,** because the card was waiting for you the whole time.
- **The expected figures pool every project,** and count a landed card under its final size (the planner's, when it changed it). Samples are small, and one person's hive sizes cards the same way everywhere.
- **Claude worked is matched by time, not `visitId`:** setup and a turn cut by a move run across two visits.
- **The size shows only on the card page and in History:** Board tiles, Home entries and mini tiles are unchanged. PRODUCT.md doesn't change.
- **Recommended in the label:** Good's " (Recommended)" follows `2026-11-30-recommended-in-the-button-label`, through `laneActions` (`LaneActionInput.route`), so Home and the card page can't disagree. The server's `good` route is unchanged.
- **Two existing tests changed, with the person's yes:** `roles.test.ts` now expects the product owner's tools to be `write_brief`, `size_card` and `set_status`, and `forYou.test.ts`'s `talking()` helper calls `size_card` before its brief turn's `set_status ready`, since an unsized Refine card's `ready` is no longer recorded. Every existing assertion stays.
- **Moved:** `minutesText` and `tokenCount` went from the frontend's `tokenWords.ts` to `packages/shared/src/words.ts`, so the backend can word the past figures.
