// The lanes a card passed, or will pass, without entering. One rule for both sides: the card page's coupon track reads
// it from the card, and every tile's from `CardSummary.skipped`, which the backend fills with it
// (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md). It covers a skipped Mockup
// (docs/specs/2026-11-28-mockup-lane-and-designer-role.md) and the lanes a card's route leaves out
// (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out).
import type { Lane } from "./index";
import { SKIP_LANES, routeSkip, type CardRoute } from "./sizes";

/** The lanes a card hasn't passed yet when it's in one of them: Mockup can't have been skipped from here. */
const NOT_PAST_MOCKUP: readonly Lane[] = ["ideas", "refine", "mockup"];

/** The lanes where the route is still being picked: it leaves nothing out until the card is past Refine. */
const ROUTE_NOT_PICKED: readonly Lane[] = ["ideas", "refine"];

/** Every lane in board order, Done last: `LANES`' order, which this file can't import without a cycle. */
const BOARD_ORDER: readonly Lane[] = ["ideas", "refine", "mockup", "spec", "plan", "build", "check", "tryit", "ship", "done"];

/**
 * The lanes a card passed or will pass without entering, in board order. Mockup: a card past it with no `mockup` went
 * from Refine straight to Spec. Then, once the card is past Refine, the lanes its route leaves out that it has no visit
 * to, those still to come included: a Check the spec keeper entered alone is a past lane, not a skipped one. A Dropped
 * card skipped every lane after the one it was dropped from, up to Done
 * (docs/specs/2026-12-16-way-out-for-stopped-cards.md, How a Dropped card shows). `route`, `visited` and `dropped`
 * missing read as none.
 */
export function skippedLanes(card: {
  lane: Lane;
  mockup: unknown;
  route?: CardRoute | null;
  visited?: readonly Lane[];
  dropped?: { from: Lane } | null;
}): Lane[] {
  const skipped = new Set<Lane>();
  if (!NOT_PAST_MOCKUP.includes(card.lane) && card.mockup === null) skipped.add("mockup");
  if (!ROUTE_NOT_PICKED.includes(card.lane)) {
    const leftOut = routeSkip(card.route);
    // SKIP_LANES is in board order, and every one of them comes after Mockup.
    for (const lane of SKIP_LANES) if (leftOut.includes(lane) && !card.visited?.includes(lane)) skipped.add(lane);
  }
  if (card.dropped) {
    const from = BOARD_ORDER.indexOf(card.dropped.from);
    for (const lane of BOARD_ORDER.slice(from + 1, -1)) skipped.add(lane);
  }
  return BOARD_ORDER.filter((lane) => skipped.has(lane));
}
