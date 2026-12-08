// @vitest-environment node
// The phone header's usage tokens and rules (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone).
import { describe, expect, it } from "vitest";

const stylesheets = import.meta.glob<string>("../**/*.css", { query: "?raw", import: "default", eager: true });
const tokens = stylesheets["./tokens.css"]!;
const header = stylesheets["../components/Header.module.css"]!;
const meter = stylesheets["../components/UsageMeter.module.css"]!;

describe("phone usage", () => {
  it("has the two bar tokens, 16px and 40px, once, in the role layer", () => {
    expect(tokens.match(/--usage-phone-bar-min:\s*16px/g)).toHaveLength(1);
    expect(tokens.match(/--usage-phone-bar-max:\s*40px/g)).toHaveLength(1);
    expect(tokens.indexOf("--usage-phone-bar-min")).toBeGreaterThan(tokens.indexOf("--usage-meter-bar-width"));
  });

  it("sets the stacked meter's own row gap, 1px, so it doesn't take the line form's wide gap", () => {
    expect(tokens.match(/--usage-phone-row-gap:\s*1px/g)).toHaveLength(1);
    const stacked = meter.slice(meter.indexOf('.meter[data-layout="stacked"]:not([data-note])'));
    expect(stacked).toMatch(/^[^}]*row-gap:\s*var\(--usage-phone-row-gap\)/);
  });

  it("keeps the phone header on one row, with Home, + and ☰ at 44px and Home's side padding at --space-2", () => {
    const phone = header.slice(header.indexOf("@media (max-width: 40rem)"));
    expect(phone).toMatch(/\.header\s*\{[^}]*flex-wrap:\s*nowrap/);
    // The row is its own box that never wraps, and Catching up's wrap is turned off on the phone.
    expect(phone).toMatch(/\.phoneRow\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(phone).toMatch(/\.header:has\(> \[data-catching-up\]\)\s*\{\s*flex-wrap:\s*nowrap/);
    expect(phone).toMatch(/\.link\s*\{[^}]*min-height:\s*var\(--target-touch\)[^}]*padding:\s*0 var\(--space-2\)/);
  });

  // The approved mockup (phone-home.html): the meter's columns and sides at --space-1, the red note's sides at --space-4.
  it("spaces the stacked meter and the red note as the mockup does", () => {
    const grid = meter.slice(meter.indexOf('.meter[data-layout="stacked"]:not([data-note])'));
    expect(grid).toMatch(/^[^}]*column-gap:\s*var\(--space-1\)/);
    const shrink = meter.slice(meter.search(/\.meter\[data-layout="stacked"\],\s*\.limitNote\[data-layout="stacked"\]\s*\{/));
    expect(shrink).toMatch(/^[^}]*padding:\s*0 var\(--space-1\)/);
    // The red note's own rule, after the rule it shares with the meter.
    const note = meter.slice(meter.lastIndexOf('.limitNote[data-layout="stacked"] {'));
    expect(note).toMatch(/^[^}]*padding:\s*0 var\(--space-4\)/);
  });
});
