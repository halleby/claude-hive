// Open the mockup ↗: one label, one href and one target for the card page's Mockup panel, the Mockup entry on Home and
// a Mockup card's Board tile, so the links can't drift apart
// (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md). A mockup with versions opens the hive's own
// viewer page, one tab per version (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
import type { MockupInfo } from "@hive/shared";
import { mockupPageHref } from "../api/client";

export const OPEN_MOCKUP = "Open the mockup ↗";

/**
 * Where Open the mockup goes: a link as it is, a page through the hive's mockup route, and versions to the viewer at
 * `/cards/<id>/mockup`, a plain app path with no phone key; null before any set_mockup.
 */
export function openMockupHref(cardId: string, mockup: Pick<MockupInfo, "folder" | "current"> | null): string | null {
  const current = mockup?.current ?? null;
  if (!mockup || !current) return null;
  if (current.kind === "versions") return `/cards/${encodeURIComponent(cardId)}/mockup`;
  return current.kind === "link" ? current.url : mockupPageHref(cardId, mockup, current.page);
}

/**
 * The tab Open the mockup opens in: the viewer's own named tab, so a second click finds it again, and a new tab with
 * noopener for a page or a link. The viewer is the hive's own page, so it needs no noopener.
 */
export function openMockupTarget(
  cardId: string,
  mockup: Pick<MockupInfo, "folder" | "current"> | null,
): { target: string; rel?: string } {
  return mockup?.current?.kind === "versions" ? { target: `mockup-${cardId}` } : { target: "_blank", rel: "noopener" };
}

/** Each version's page href, built as a page is, for the viewer's frames; empty unless the mockup is a set of versions. */
export function versionLinks(
  cardId: string,
  mockup: Pick<MockupInfo, "folder" | "current"> | null,
): { name: string; folder: string; href: string }[] {
  const current = mockup?.current ?? null;
  if (!mockup || current?.kind !== "versions") return [];
  return current.versions.map((v) => ({ name: v.name, folder: v.folder, href: mockupPageHref(cardId, mockup, v.page) }));
}
