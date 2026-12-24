/**
 * The version this browser showed last in the mockup's viewer, per card
 * (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, Which version shows). Kept in this browser like
 * the last chat. Plain functions, no hook: only the viewer reads it. A storage that refuses keeps nothing, and stale
 * entries stay.
 */

export const LAST_VERSION_KEY = "hive.mockupVersion";

// Card id to version folder. A missing key, a parse error, a storage that throws, or JSON that isn't an object all read
// as nothing remembered; a value that isn't a string reads as nothing for that card.
function readMap(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(LAST_VERSION_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** The folder of the version this browser showed last for the card, or null. */
export function lastVersion(cardId: string): string | null {
  const value = readMap()[cardId];
  return typeof value === "string" ? value : null;
}

export function rememberVersion(cardId: string, folder: string): void {
  const map = readMap();
  if (map[cardId] === folder) return;
  try {
    localStorage.setItem(LAST_VERSION_KEY, JSON.stringify({ ...map, [cardId]: folder }));
  } catch {
    // Storage refused: nothing is remembered, and the address still keeps the version over a reload.
  }
}
