// @vitest-environment node
// The phone layout's CSS (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The page at phone width). jsdom has no
// layout, so this pins the stylesheets as text: every phone rule sits under the one written-out 40rem query that
// PHONE_QUERY names, a compact Button is a full target there, and text fields are 16px there. Files are read through
// Vite's glob, as styles/pageWidth.test.ts reads them.
import { describe, expect, it } from "vitest";
import { PHONE_QUERY } from "../components/phone";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const file = (path: string) => stylesheets[`../${path}`]!;

const QUERY = `@media ${PHONE_QUERY}`;

/** The bodies of every block opened by `header`, braces matched. */
function blocks(source: string, header: string): string[] {
  const found: string[] = [];
  let from = 0;
  for (;;) {
    const start = source.indexOf(`${header} {`, from);
    if (start === -1) return found;
    const open = source.indexOf("{", start);
    let depth = 1;
    let i = open + 1;
    while (depth > 0 && i < source.length) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}") depth--;
      i++;
    }
    found.push(source.slice(open + 1, i - 1));
    from = i;
  }
}

/** The stylesheet with its phone blocks cut out. */
function outsidePhone(source: string): string {
  let rest = source;
  for (const body of blocks(source, QUERY)) rest = rest.replace(body, "");
  return rest;
}

const phone = (path: string) => blocks(file(path), QUERY).join("\n");

describe("the phone breakpoint", () => {
  it("reads the stylesheets as text", () => {
    expect(tokens).toContain("--text-input-touch");
    expect(Object.keys(stylesheets).length).toBeGreaterThan(20);
  });

  it("is written out as (max-width: 40rem) in PHONE_QUERY", () => {
    expect(PHONE_QUERY).toBe("(max-width: 40rem)");
  });

  it("is the only 40rem media query any stylesheet writes", () => {
    for (const [path, source] of Object.entries(stylesheets)) {
      const queries = [...source.matchAll(/@media[^{]*40rem[^{]*/g)].map((m) => m[0].trim());
      for (const q of queries) expect(q, path).toBe(QUERY);
    }
  });

  // The Pair page's own field is 16px at every width, so it isn't listed: these are the layout's own stylesheets.
  const LAYOUT = [
    "./global.css",
    "../components/Header.module.css",
    "../components/HeaderMenu.module.css",
    "../components/NewIdea.module.css",
    "../components/PendingCard.module.css",
    "../components/AddIdea.module.css",
    "../components/IdeaItem.module.css",
    "../components/PhoneHome.module.css",
    "../components/ui/Button.module.css",
  ];

  it("holds every phone-only value, the scrim and the touch font size, inside the phone query", () => {
    for (const path of LAYOUT) {
      const source = stylesheets[path]!;
      const outside = outsidePhone(source);
      expect(outside, path).not.toContain("var(--text-input-touch)");
      expect(outside, path).not.toContain("var(--color-scrim)");
    }
  });
});

// docs/changelog/2026-12-10-upstream-through-013e445.md, Scrolling on a phone: jsdom has no layout, so this pins that the
// offset is the header's own parts, so a change to the header's phone padding or targets shows up here.
describe("what scrolls into view on a phone", () => {
  it("stops below the pinned header, at the height its row, padding and hairline add up to", () => {
    expect(blocks(stylesheets["./global.css"]!, QUERY).join("\n")).toMatch(/html\s*\{\s*scroll-padding-top: var\(--header-height-phone\)/);
    expect(tokens).toContain("--header-height-phone: calc(var(--target-touch) + 2 * var(--space-2) + var(--border-width))");
    const header = blocks(phone("components/Header.module.css"), ".header")[0];
    expect(header).toContain("position: sticky");
    expect(header).toContain("padding: var(--space-2) 0 var(--space-2) var(--page-gutter-phone)");
  });
});

describe("targets and fields on a phone", () => {
  it("makes a compact Button var(--target-touch) (44px) tall, in var(--text-base)", () => {
    const rules = blocks(phone("components/ui/Button.module.css"), ".button[data-compact]");
    expect(rules).toHaveLength(1);
    expect(rules[0]).toContain("min-height: var(--target-touch)");
    expect(rules[0]).toContain("font-size: var(--text-base)");
  });

  it("makes every Button, the header's Home link and ☰ var(--target-touch) tall, whatever their desktop size", () => {
    const button = phone("components/ui/Button.module.css");
    expect(button).toMatch(/\.button,\s*\.button\[data-size="sm"\],\s*\[data-segmented\] \.button\s*\{\s*min-height: var\(--target-touch\)/);
    expect(blocks(phone("components/Header.module.css"), ".link")[0]).toContain("min-height: var(--target-touch)");
    const menu = blocks(phone("components/HeaderMenu.module.css"), ".wrap > button")[0];
    expect(menu).toContain("width: var(--target-touch)");
    expect(menu).toContain("height: var(--target-touch)");
  });

  it("sets var(--text-input-touch) on every text field's stylesheet", () => {
    const withFields = [
      "styles/global.css",
      "components/NewIdea.module.css",
      "components/PendingCard.module.css",
      "components/AddIdea.module.css",
      "components/IdeaItem.module.css",
    ];
    for (const path of withFields) {
      const base = path.replace(/^/, "");
      const source = path.startsWith("styles/") ? stylesheets[`./${path.slice(7)}`]! : file(path);
      const inPhone = blocks(source, QUERY).join("\n");
      expect(inPhone, base).toMatch(/font-size:\s*var\(--text-input-touch\)/);
    }
    expect(phone("components/PendingCard.module.css")).toMatch(/\.free,\s*\.message\s*\{[^}]*--text-input-touch/);
  });

  it("puts the new components' phone rules under the query", () => {
    for (const path of ["components/PhoneHome.module.css"]) {
      const outside = outsidePhone(file(path)).replace(/\/\*[\s\S]*?\*\//g, "").replace(QUERY, "");
      expect(outside.replace(/[\s{}]/g, ""), path).toBe("");
    }
    expect(phone("components/Header.module.css")).toContain("position: sticky");
    expect(outsidePhone(file("components/Header.module.css"))).not.toContain("position: sticky");
    // ☰ holds the version at every width, and Home the Projects filter on a phone: the header has no rule for either.
    expect(file("components/Header.module.css")).not.toMatch(/\.version\b/);
    expect(phone("components/Header.module.css")).toMatch(/\.board,\s*\.wide\s*\{\s*display:\s*none/);
  });
});

describe("the remote-access tokens", () => {
  it("exist once, the same in both themes, with the phone's 16px fields and 44px targets", () => {
    for (const name of [
      "--text-input-touch",
      "--target-touch",
      "--color-scrim",
      "--color-qr-fg",
      "--color-qr-bg",
      "--qr-size",
      "--pair-width",
      "--address-max-width",
    ]) {
      expect(tokens, name).toMatch(new RegExp(`${name}\\s*:`));
    }
    expect(tokens).toMatch(/--text-input-touch:\s*16px/);
    expect(tokens).toMatch(/--target-touch:\s*44px/);
    // The dark theme overrides only the role tokens tokens.test.ts lists: the scrim dims both themes with one value,
    // and the pairing code stays dark on light in both, so a camera reads it.
    const dark = tokens.slice(tokens.indexOf(':root[data-theme="dark"] {'));
    for (const name of ["--color-scrim", "--color-qr-fg", "--color-qr-bg"]) expect(dark, name).not.toContain(`${name}:`);
  });
});
