// Open the mockup ↗ as one anchor for the Mockup panel, Home's Mockup entry and a Mockup card's Board tile
// (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, The link).
import type { MockupInfo } from "@hive/shared";
import { ButtonAnchor } from "./ui/Button";
import { OPEN_MOCKUP, openMockupHref, openMockupTarget } from "./mockupLink";

/**
 * Draws nothing until the designer has named a mockup. `button` draws the same anchor as a button, in that tier: the
 * Mockup lane's panel on a wide window, where opening the mockup is the lane's own step.
 */
export function OpenMockupLink({
  cardId,
  mockup,
  className,
  button,
}: {
  cardId: string;
  mockup: Pick<MockupInfo, "folder" | "current"> | null;
  className?: string;
  button?: "primary" | "secondary";
}) {
  const href = openMockupHref(cardId, mockup);
  if (!href) return null;
  const { target, rel } = openMockupTarget(cardId, mockup);
  if (button) {
    return (
      <ButtonAnchor variant={button} className={className} href={href} target={target} rel={rel}>
        {OPEN_MOCKUP}
      </ButtonAnchor>
    );
  }
  return (
    <a className={className} href={href} target={target} rel={rel}>
      {OPEN_MOCKUP}
    </a>
  );
}
