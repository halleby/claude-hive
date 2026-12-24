// Open the mockup ↗ as one anchor for the Mockup panel, Home's Mockup entry and a Mockup card's Board tile
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The link).
import type { MockupInfo } from "@hive/shared";
import { OPEN_MOCKUP, openMockupHref, openMockupTarget } from "./mockupLink";

/** Draws nothing until the designer has named a mockup. */
export function OpenMockupLink({
  cardId,
  mockup,
  className,
}: {
  cardId: string;
  mockup: Pick<MockupInfo, "folder" | "current"> | null;
  className?: string;
}) {
  const href = openMockupHref(cardId, mockup);
  if (!href) return null;
  const { target, rel } = openMockupTarget(cardId, mockup);
  return (
    <a className={className} href={href} target={target} rel={rel}>
      {OPEN_MOCKUP}
    </a>
  );
}
