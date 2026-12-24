import { describe, expect, it } from "vitest";
import { briefDifferences, openDifferences } from "./differences";

const spec = (section: string) =>
  `# A card\n\n## The result\n\n- **What:** The app.\n- **Goes to:** The app.\n- **Steps outside the repo:** none.\n\n` +
  `${section}\n\n## Key decisions\n\n- None.\n`;

/**
 * This card's own section, copied from docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md: the shared
 * package reads no files, and the copy keeps the fixture fixed when the spec changes.
 */
const OWN = spec(`## Differences from the brief

- **What done looks like**
  - Brief: The Spec lane shows the retelling, and the list under it, above Sign off.
  - Spec: The retelling and the list sit at the top of the Spec panel, under the lane bar that holds Sign off.
  - Settled: You picked version A, "In the Spec panel, above the spec", in Mockup.
- **What done looks like**
  - Brief: The writer marks a listed difference that you asked for in the Spec chat as settled.
  - Spec: A point you asked for or chose after the brief counts as settled: in the Mockup chat, by the version you
    picked, or in the Spec chat.
  - Why: A change you already made in Mockup would otherwise stop Review & sign off until you said it again in Spec.
- **Out of scope**
  - Brief: Sign off on a minor or small card: it stays yours already, so nothing changes there.
  - Spec: On a minor or small card, an answer the hive took for you never settles a difference.
  - Settled: You chose "Hive answers never settle" in the Spec chat.`);

describe("briefDifferences", () => {
  it("parses this card's own spec, with its wrapped lines joined", () => {
    const parsed = briefDifferences(OWN);
    expect("items" in parsed && parsed.items).toEqual([
      {
        part: "What done looks like",
        brief: "The Spec lane shows the retelling, and the list under it, above Sign off.",
        spec: "The retelling and the list sit at the top of the Spec panel, under the lane bar that holds Sign off.",
        settled: "You picked version A, \"In the Spec panel, above the spec\", in Mockup.",
        why: null,
      },
      {
        part: "What done looks like",
        brief: "The writer marks a listed difference that you asked for in the Spec chat as settled.",
        spec: "A point you asked for or chose after the brief counts as settled: in the Mockup chat, by the version you " +
          "picked, or in the Spec chat.",
        settled: null,
        why: "A change you already made in Mockup would otherwise stop Review & sign off until you said it again in Spec.",
      },
      {
        part: "Out of scope",
        brief: "Sign off on a minor or small card: it stays yours already, so nothing changes there.",
        spec: "On a minor or small card, an answer the hive took for you never settles a difference.",
        settled: "You chose \"Hive answers never settle\" in the Spec chat.",
        why: null,
      },
    ]);
    expect(openDifferences(OWN)).toBe(1);
  });

  it("reads the same with Windows line ends", () => {
    expect(briefDifferences(OWN.replace(/\r?\n/g, "\r\n"))).toEqual(briefDifferences(OWN.replace(/\r\n/g, "\n")));
  });

  it("reads `None.` as no differences", () => {
    expect(briefDifferences(spec("## Differences from the brief\n\nNone."))).toEqual({ items: [] });
    expect(openDifferences(spec("## Differences from the brief\n\nNone."))).toBe(0);
  });

  it("counts every difference settled as none open", () => {
    const text = spec([
      "## Differences from the brief", "",
      "- **Out of scope**", "  - Brief: A.", "  - Spec: B.", "  - Settled: You asked for B in the Spec chat.",
      "- **The result**", "  - **Brief:** C.", "  - **Spec:** D.", "  - **Settled:** You picked version D.",
    ].join("\n"));
    expect(openDifferences(text)).toBe(0);
    expect(briefDifferences(text)).toMatchObject({ items: [{ part: "Out of scope" }, { part: "The result", brief: "C.", settled: "You picked version D." }] });
  });

  it("counts an item with no Settled and no Why as not settled", () => {
    expect(openDifferences(spec("## Differences from the brief\n\n- **Out of scope**\n  - Brief: A.\n  - Spec: B.\n"))).toBe(1);
  });

  it("fails closed on a missing section", () => {
    expect(briefDifferences(spec(""))).toEqual({ error: "The spec has no `## Differences from the brief` section." });
    expect(openDifferences(null)).toEqual({ error: "The spec has no `## Differences from the brief` section." });
  });

  it("fails closed on an empty section", () => {
    expect(briefDifferences(spec("## Differences from the brief\n\n"))).toEqual({
      error: "The spec's `## Differences from the brief` is empty.",
    });
  });

  it("fails closed on an item without Brief or Spec", () => {
    expect(briefDifferences(spec("## Differences from the brief\n\n- **Out of scope**\n  - Spec: B.\n  - Why: C.\n"))).toEqual({
      error: "The difference “Out of scope” has no `Brief:` line.",
    });
    expect(briefDifferences(spec("## Differences from the brief\n\n- **Out of scope**\n  - Brief: A.\n"))).toEqual({
      error: "The difference “Out of scope” has no `Spec:` line.",
    });
  });

  it("fails closed on other text", () => {
    const error = (section: string) => {
      const parsed = briefDifferences(spec(`## Differences from the brief\n\n${section}`));
      return "error" in parsed ? parsed.error : null;
    };
    expect(error("The spec follows the brief.")).toBe(
      "`## Differences from the brief` has a line that isn't a difference: “The spec follows the brief.”.",
    );
    expect(error("None.\n- **Out of scope**\n  - Brief: A.\n  - Spec: B.")).toMatch(/isn't a difference: “None\.”/);
    expect(error("- **Out of scope**\n  - Brief: A.\n  - Spec: B.\n  - Note: C.")).toMatch(/isn't a difference: “- Note: C\.”/);
    expect(error("  - Brief: A.\n  - Spec: B.")).toMatch(/isn't a difference/);
    expect(error("- **Out of scope**\n  - Brief: A.\n  - Brief: B.\n  - Spec: C.")).toBe("The difference “Out of scope” has two `Brief:` lines.");
    expect(error("- **Out of scope**\n  - Brief:\n  - Spec: C.")).toBe("The difference “Out of scope” has an empty `Brief:` line.");
    expect(error("### Notes\n\nNone.")).toMatch(/isn't a difference: “### Notes”/);
  });
});
