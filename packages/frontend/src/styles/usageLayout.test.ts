// @vitest-environment node
// The Usage page's windows, side by side (docs/changelog/2026-12-23-usage-windows-side-by-side.md). jsdom has no layout,
// so this pins the CSS as text, read through Vite's glob, as styles/pageWidth.test.ts reads it.
import { describe, expect, it } from "vitest";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const text = (path: string) => stylesheets[path]!.replace(/\r\n/g, "\n");
const tokens = text("./tokens.css");
const usage = text("../pages/Usage.module.css");

const phoneStart = usage.indexOf("@media (max-width: 40rem) {");
const base = usage.slice(0, phoneStart);
const phone = usage.slice(phoneStart);

/** The body of the rule for exactly `selector`, at the start of a line; "" when there is none. */
function body(source: string, selector: string, indent = ""): string {
  const head = `\n${indent}${selector} {`;
  const start = source.indexOf(head);
  return start === -1 ? "" : source.slice(start + head.length, source.indexOf("}", start));
}

describe("Usage page layout", () => {
  it("lays a subscription's windows in as many columns as fit, and never one wider than the page", () => {
    expect(tokens.match(/--usage-window-min-width:\s*240px;/g)).toHaveLength(1);
    const limits = body(base, ".limits");
    expect(limits).toContain("display: grid;");
    expect(limits).toContain("grid-template-columns: repeat(auto-fill, minmax(min(var(--usage-window-min-width), 100%), 1fr));");
  });

  it("stacks them on a phone, in the file's one phone block, which comes last so it beats the rules above", () => {
    expect(usage.match(/@media/g)).toHaveLength(1);
    const stacked = body(phone, ".limits", "  ");
    expect(stacked).toContain("display: flex;");
    expect(stacked).toContain("flex-direction: column;");
    expect(phone.trimEnd().endsWith("\n}")).toBe(true);
    expect(phone.match(/^\}/gm)).toHaveLength(1);
  });

  it("keeps a long window name inside its column, and a percent on one line", () => {
    expect(body(base, ".limit")).toContain("min-width: 0;");
    expect(body(base, ".limitPercent")).toContain("white-space: nowrap;");
  });
});
