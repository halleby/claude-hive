// Open the mockup ↗'s href and target, shared by the card page's Mockup panel, the Mockup entry on Home and a Mockup
// card's Board tile (docs/specs/2026-11-30-mockup-entry-on-for-you-links-to-the-moc.md); a mockup with versions opens
// the viewer (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md).
import { afterEach, describe, expect, it } from "vitest";
import { mockupHref, setMockupKey } from "../api/client";
import { OPEN_MOCKUP, openMockupHref, openMockupTarget, versionLinks } from "./mockupLink";

describe("openMockupHref", () => {
  it("is null for no mockup, and for one the designer hasn't named yet", () => {
    expect(openMockupHref("c1", null)).toBeNull();
    expect(openMockupHref("c1", { folder: "docs/mockups/x", current: null })).toBeNull();
  });

  it("opens a page through the hive's mockup route, with the folder cut off", () => {
    expect(openMockupHref("c1", { folder: "docs/mockups/x", current: { kind: "pages", page: "docs/mockups/x/index.html" } }))
      .toBe("/api/cards/c1/mockup/index.html");
  });

  it("encodes each segment of a page's path but keeps the slashes", () => {
    const current = { kind: "pages" as const, page: "docs/mockups/x/a b/c#d.html" };
    expect(openMockupHref("c1", { folder: "docs/mockups/x", current })).toBe("/api/cards/c1/mockup/a%20b/c%23d.html");
  });

  it("opens a link as it is", () => {
    const current = { kind: "link" as const, url: "https://claude.ai/design/abc" };
    expect(openMockupHref("c1", { folder: "docs/mockups/x", current })).toBe("https://claude.ai/design/abc");
  });

  it("says Open the mockup ↗", () => {
    expect(OPEN_MOCKUP).toBe("Open the mockup ↗");
  });
});

describe("over Meshnet, with the phone's mockup key", () => {
  afterEach(() => setMockupKey(null));
  const pages = { folder: "docs/mockups/x", current: { kind: "pages" as const, page: "docs/mockups/x/a b/index.html" } };

  it("builds /api/m/<key>/cards/<id>/mockup/<path> for mockupHref and Open the mockup", () => {
    setMockupKey("k 1");
    expect(mockupHref("c1", "a b/i.css")).toBe("/api/m/k%201/cards/c1/mockup/a%20b/i.css");
    expect(openMockupHref("c1", pages)).toBe("/api/m/k%201/cards/c1/mockup/a%20b/index.html");
  });

  it("is unchanged without a key", () => {
    setMockupKey("k");
    setMockupKey(null);
    expect(mockupHref("c1", "i.css")).toBe("/api/cards/c1/mockup/i.css");
    expect(openMockupHref("c1", pages)).toBe("/api/cards/c1/mockup/a%20b/index.html");
  });

  it("opens a Claude Design link as it is", () => {
    setMockupKey("k");
    const current = { kind: "link" as const, url: "https://claude.ai/design/abc" };
    expect(openMockupHref("c1", { folder: "docs/mockups/x", current })).toBe("https://claude.ai/design/abc");
  });
});

describe("versionLinks", () => {
  afterEach(() => setMockupKey(null));
  const versions = {
    folder: "docs/mockups/c1",
    current: {
      kind: "versions" as const,
      versions: [
        { name: "A · Slider", folder: "a-slider", page: "docs/mockups/c1/a-slider/index.html" },
        { name: "B · Field", folder: "b-field", page: "docs/mockups/c1/b-field/index.html" },
      ],
    },
  };

  it("gives each version's href under the card's mockup route", () => {
    expect(versionLinks("c1", versions)).toEqual([
      { name: "A · Slider", folder: "a-slider", href: "/api/cards/c1/mockup/a-slider/index.html" },
      { name: "B · Field", folder: "b-field", href: "/api/cards/c1/mockup/b-field/index.html" },
    ]);
  });

  it("builds them under a phone's key path", () => {
    setMockupKey("k 1");
    expect(versionLinks("c1", versions)[1]?.href).toBe("/api/m/k%201/cards/c1/mockup/b-field/index.html");
  });

  it("is empty unless the mockup is versions, and openMockupHref opens the viewer for versions", () => {
    expect(versionLinks("c1", null)).toEqual([]);
    expect(versionLinks("c1", { folder: "docs/mockups/c1", current: { kind: "pages", page: "docs/mockups/c1/index.html" } })).toEqual([]);
    expect(openMockupHref("c1", versions)).toBe("/cards/c1/mockup");
  });
});

describe("openMockupTarget", () => {
  const versions = {
    folder: "docs/mockups/c1",
    current: { kind: "versions" as const, versions: [{ name: "A", folder: "a", page: "docs/mockups/c1/a/index.html" }] },
  };

  it("opens versions in the viewer's own named tab, with no noopener", () => {
    expect(openMockupTarget("c1", versions)).toEqual({ target: "mockup-c1" });
  });

  it("opens a page and a link in a new tab with noopener", () => {
    const page = { folder: "docs/mockups/c1", current: { kind: "pages" as const, page: "docs/mockups/c1/index.html" } };
    const link = { folder: "docs/mockups/c1", current: { kind: "link" as const, url: "https://claude.ai/design/abc" } };
    expect(openMockupTarget("c1", page)).toEqual({ target: "_blank", rel: "noopener" });
    expect(openMockupTarget("c1", link)).toEqual({ target: "_blank", rel: "noopener" });
  });
});
