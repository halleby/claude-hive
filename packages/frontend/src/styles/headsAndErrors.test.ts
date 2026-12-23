// @vitest-environment node
// What the design review of 2026-12-23 settled (docs/changelog/2026-12-23-design-review-fixes.md). jsdom has no layout,
// so this pins the CSS behind it: no heading keeps the browser's margins, a panel that sets its own gap has no second one
// under its head, a card title's first line carries the project's mark, and an error has no side rail.
import { describe, expect, it } from "vitest";

const sheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const flat = (path: string) => sheets[path]!.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
/** The body of the first rule whose selector list ends in `selector`. */
const rule = (path: string, selector: string) => {
  const source = flat(path);
  const at = source.indexOf(`${selector} {`);
  return at === -1 ? "" : source.slice(at + selector.length + 2, source.indexOf("}", at));
};

describe("heads and errors", () => {
  it("resets every heading level's margin, so a sub-heading's space is its panel's", () => {
    expect(flat("./global.css")).toMatch(/h1, h2, h3, h4, h5, h6, p, ul \{ margin: 0; \}/);
  });

  it("leaves the space under a head to a panel that has a gap of its own", () => {
    expect(rule("../pages/Settings.module.css", ".panel > h2")).toContain("margin-bottom: 0;");
    expect(rule("../components/PhoneHome.module.css", ".offer > h2")).toContain("margin-bottom: 0;");
  });

  it("makes a card title's button a block, so the project's mark stands on the title's first line", () => {
    expect(rule("../components/CardTitle.module.css", ".button")).toContain("display: block;");
  });

  it("draws no side rail on an error or a delete question", () => {
    for (const [path, source] of Object.entries(sheets)) {
      expect(source, path).not.toMatch(/box-shadow:\s*inset var\(--rail-width/);
    }
  });

  it("makes a small text button 24px high, and a mockup's link a thumb's target on a phone", () => {
    expect(rule("../components/ui/ChatBubble.module.css", ".noteMore")).toContain("min-height: var(--control-height-sm);");
    expect(rule("../components/ChatLog.module.css", ".outputMore")).toContain("min-height: var(--control-height-sm);");
    const mockup = flat("../components/MockupPanel.module.css");
    expect(mockup.slice(mockup.indexOf("@media (max-width: 40rem)"))).toContain("min-height: var(--target-touch);");
  });

  it("narrows Home's column and action in a small desktop window, so a title keeps room", () => {
    const source = flat("../pages/ForYou.module.css");
    const narrow = source.slice(source.indexOf("@media (max-width: 72rem)"), source.indexOf("@media (max-width: 60rem)"));
    expect(narrow).toContain("var(--progress-col-width-narrow)");
    expect(narrow).toContain("var(--entry-action-max-width-narrow)");
  });
});
