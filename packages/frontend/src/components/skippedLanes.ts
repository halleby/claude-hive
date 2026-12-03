// The rule lives in the shared package, so the backend fills a tile's `CardSummary.skipped` with the same answer the card
// page's track draws: a skipped Mockup and the lanes the card's route leaves out
// (docs/changelog/2026-12-03-coupon-track-on-tiles-and-home.md,
// docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
export { skippedLanes } from "@hive/shared";
