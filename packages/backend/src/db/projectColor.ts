import { PROJECT_COLORS, PROJECT_ICONS, type ProjectColor, type ProjectIcon } from "@hive/shared";

/**
 * The order new projects take their colors in. The palette runs by hue, for the picker, so its neighbours look alike:
 * a new project takes these first, which don't, then the rest in palette order.
 */
const FIRST_COLORS: readonly ProjectColor[] = [
  "blue", "orange", "green", "purple", "pink", "teal", "amber", "slate",
  "indigo", "sky", "lime", "rose", "red", "brown", "mint", "gold",
];
export const COLOR_ORDER: readonly ProjectColor[] = [
  ...FIRST_COLORS,
  ...PROJECT_COLORS.map((c) => c.id).filter((id) => !FIRST_COLORS.includes(id)),
];

/** A palette key, as the projects table stores it. */
export function isProjectColor(value: unknown): value is ProjectColor {
  return typeof value === "string" && PROJECT_COLORS.some((c) => c.id === value);
}

/** An icon id, as the projects table stores it. */
export function isProjectIcon(value: unknown): value is ProjectIcon {
  return typeof value === "string" && PROJECT_ICONS.some((i) => i.id === value);
}

/**
 * The first value in `order` nobody uses, and once all are taken, the least-used one, earliest in order on a tie.
 * `taken` holds every value already in use, once per project that uses it.
 */
function leastUsed<T extends string>(order: readonly T[], taken: readonly T[]): T {
  const uses = new Map<T, number>(order.map((v) => [v, 0]));
  for (const value of taken) if (uses.has(value)) uses.set(value, uses.get(value)! + 1);
  let best = order[0]!;
  for (const value of order) if (uses.get(value)! < uses.get(best)!) best = value;
  return best;
}

/**
 * The color a new project gets (docs/specs/2026-11-28-project-colors-on-a-new-projects-page.md, Picked automatically):
 * the first color in `COLOR_ORDER` nobody uses, and once all are taken, the least-used one, earliest in order on a tie.
 */
export function nextProjectColor(taken: readonly ProjectColor[]): ProjectColor {
  return leastUsed(COLOR_ORDER, taken);
}

/** The icon a new project gets, by the same rule as its color, over `PROJECT_ICONS` (docs/specs/2026-12-05-clearer-project-headings-without-the-dot.md). */
export function nextProjectIcon(taken: readonly ProjectIcon[]): ProjectIcon {
  return leastUsed(PROJECT_ICONS.map((i) => i.id), taken);
}
