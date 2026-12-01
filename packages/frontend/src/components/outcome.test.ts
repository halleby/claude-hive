import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { outcomeParts, outcomeSection } from "./outcome";

describe("outcomeSection", () => {
  it("cuts from the Outcome heading to the next ## heading, without the heading", () => {
    const spec = "# Title\n\n## Outcome\n\n- one\n- two\n\n### Sub\n\nmore\n\n## Design\n\ntext";
    expect(outcomeSection(spec)).toBe("- one\n- two\n\n### Sub\n\nmore");
  });

  it("runs to the end when Outcome is the last section", () => {
    expect(outcomeSection("## Outcome\n- a\n")).toBe("- a");
  });

  it("is null without an Outcome section, without text, or with an empty one", () => {
    expect(outcomeSection("## Design\n\nx")).toBeNull();
    expect(outcomeSection(null)).toBeNull();
    expect(outcomeSection("## Outcome\n\n## Design\nx")).toBeNull();
  });
});

describe("outcomeParts", () => {
  const bullets = "- **It starts by itself:** the app is up.\n- Second one, plain.";
  it("reads the bullets after each of the three label forms", () => {
    for (const label of ["**How to verify:**", "**How to verify**:", "### How to verify"]) {
      const parts = outcomeParts(`## Outcome\n\n**What you get:**\n\n- A thing\n\n${label}\n\n${bullets}\n\n## Next`);
      expect(parts.verify.map((b) => b.lead)).toEqual(["It starts by itself", "Second one, plain."]);
      expect(parts.get).toBe("- A thing");
    }
  });

  it("stops at the first line that is not a bullet, indented or blank", () => {
    const parts = outcomeParts("## Outcome\n\n**How to verify:**\n\n- one\n\n- two\nlazy line\n- three");
    expect(parts.verify.map((b) => b.key)).toEqual(["one", "two"]);
    expect(parts.get).toBe("lazy line\n- three");
  });

  it("keeps nested lists in markdown and joins the lines into the key", () => {
    const parts = outcomeParts("## Outcome\n\n**How to verify:**\n\n- Put a card in Try it\n  with two lines.\n  - nested a\n  - nested b\n- next");
    const [first] = parts.verify;
    expect(first?.markdown).toBe("Put a card in Try it\nwith two lines.\n- nested a\n- nested b");
    expect(first?.key).toBe("Put a card in Try it with two lines. - nested a - nested b");
  });

  it("takes a bold lead without the ** and the colon, keeping other Markdown", () => {
    const parts = outcomeParts("## Outcome\n**How to verify:**\n- **Run `npm test`:** it passes.\n- **Plain lead** then text");
    expect(parts.verify.map((b) => b.lead)).toEqual(["Run `npm test`", "Plain lead"]);
  });

  it("takes the first sentence otherwise, cut near 80 characters with an ellipsis", () => {
    const long = "word ".repeat(30).trim();
    const parts = outcomeParts(`## Outcome\n**How to verify:**\n- Short one. And more.\n- ${long}`);
    expect(parts.verify[0]?.lead).toBe("Short one.");
    const lead = parts.verify[1]?.lead ?? "";
    expect(lead.endsWith("…")).toBe(true);
    expect(lead.length).toBeLessThanOrEqual(81);
  });

  it("drops the What you get label and gives no bullets as an empty list", () => {
    expect(outcomeParts("## Outcome\n\n**What you get:**\n\n- A\n").verify).toEqual([]);
    expect(outcomeParts("## Outcome\n\n**What you get:**\n\n- A\n**How to verify:**\n- x").get).toBe("- A");
    expect(outcomeParts(null)).toEqual({ get: null, verify: [] });
  });

  it("reads this card's own spec: bullets without a bold lead use their first sentence", () => {
    const spec = readFileSync(resolve(__dirname, "../../../../docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md"), "utf8");
    const parts = outcomeParts(spec);
    expect(parts.verify.length).toBeGreaterThan(3);
    expect(parts.verify[0]?.lead).toMatch(/^Put a card in Try it whose setup has a run-once command/);
    expect(parts.get).toMatch(/^- A card whose setup found a command/);
  });
});
