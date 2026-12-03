import { LANES, routeSkip, type CardDetail, type Lane } from "@hive/shared";

/**
 * The lanes a card passed or will pass without entering, in board order. Mockup: a card past it with no `mockup` went
 * from Refine straight to Spec (docs/specs/2026-11-28-mockup-lane-and-designer-role.md). Then, once the card is past
 * Refine, the lanes its route leaves out that it has no visit to: a Check the keeper entered alone is not one of them
 * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out).
 */
export function skippedLanes(
  detail: Pick<CardDetail, "lane" | "mockup"> & Partial<Pick<CardDetail, "route" | "visited">>,
): Lane[] {
  const index = (lane: Lane) => LANES.findIndex((l) => l.id === lane);
  const skipped = new Set<Lane>();
  if (index(detail.lane) > index("mockup") && detail.mockup === null) skipped.add("mockup");
  if (index(detail.lane) > index("refine")) {
    for (const lane of routeSkip(detail.route)) if (!detail.visited?.includes(lane)) skipped.add(lane);
  }
  return LANES.map((l) => l.id).filter((lane) => skipped.has(lane));
}
