// Open the mockup ↗: one label and one href for the card page's Mockup panel and the Mockup entry on For you, so the
// two links can't drift apart (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md).
import type { MockupInfo } from "@hive/shared";
import { mockupPageHref } from "../api/client";

export const OPEN_MOCKUP = "Open the mockup ↗";

/** Where Open the mockup goes: a link as it is, pages through the hive's mockup route; null before any set_mockup. */
export function openMockupHref(cardId: string, mockup: Pick<MockupInfo, "folder" | "current"> | null): string | null {
  const current = mockup?.current ?? null;
  if (!mockup || !current) return null;
  if (current.kind === "versions") return null;
  return current.kind === "link" ? current.url : mockupPageHref(cardId, mockup, current.page);
}

/** Each version's Open ↗ href, built as a page is; empty unless the mockup is a set of versions. */
export function versionLinks(
  cardId: string,
  mockup: Pick<MockupInfo, "folder" | "current"> | null,
): { name: string; folder: string; href: string }[] {
  const current = mockup?.current ?? null;
  if (!mockup || current?.kind !== "versions") return [];
  return current.versions.map((v) => ({ name: v.name, folder: v.folder, href: mockupPageHref(cardId, mockup, v.page) }));
}
