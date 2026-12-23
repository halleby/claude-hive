import { describe, expect, it } from "vitest";
import { howToVerify, outcomeSection, specChapters, whatYouGet } from "./specChapters";

const spec = [
  "# Bigger font",
  "",
  "Intro.",
  "",
  "## Outcome",
  "",
  "**What you get:**",
  "",
  "- A size per printer.",
  "",
  "```md",
  "## Key decisions",
  "not a heading: it's inside a fence",
  "```",
  "",
  "## Key Decisions",
  "",
  "- **Per printer** (new).",
  "",
  "### A subsection stays in",
  "",
  "## Goals",
  "",
  "- Readable labels.",
].join("\n");

describe("specChapters", () => {
  it("takes Outcome and Key decisions with their headings, up to the next chapter, in the spec's order", () => {
    expect(specChapters(spec)).toEqual([
      "## Outcome\n\n**What you get:**\n\n- A size per printer.\n\n```md\n## Key decisions\nnot a heading: it's inside a fence\n```",
      "## Key Decisions\n\n- **Per printer** (new).\n\n### A subsection stays in",
    ]);
  });

  it("ends a chapter at the spec's title too, and finds nothing in a spec without them", () => {
    expect(specChapters("## Outcome\n\n- Done.\n# Appendix\n\nMore.")).toEqual(["## Outcome\n\n- Done."]);
    expect(specChapters("# Title\n\n## Goals\n\n- One.")).toEqual([]);
    expect(specChapters("")).toEqual([]);
  });

  it("reads a chapter that runs to the end of the file", () => {
    expect(specChapters("## Goals\n\n- One.\n\n## Outcome\n\n- Last.\n")).toEqual(["## Outcome\n\n- Last."]);
  });

  it("reads a spec with Windows line endings", () => {
    expect(specChapters("# T\r\n\r\n## Outcome\r\n\r\n- A.\r\n\r\n## Goals\r\n- B.\r\n")).toEqual(["## Outcome\n\n- A."]);
  });

  it("keeps a fence open past a line with an info string, and ends a chapter at an empty heading", () => {
    expect(specChapters("## Outcome\n```\n```ts\n## Goals\n```\n## Goals\n- B.")).toEqual([
      "## Outcome\n```\n```ts\n## Goals\n```",
    ]);
    expect(specChapters("## Outcome\n- A.\n##\n- B.")).toEqual(["## Outcome\n- A."]);
  });
});

describe("whatYouGet", () => {
  const outcome = (body: string[], after: string[] = ["", "## Key decisions", "", "- **Per printer** (new)."]) =>
    ["# Bigger font", "", "Intro.", "", "## Outcome", "", ...body, ...after].join("\n");

  it("takes the Markdown under What you get up to How to verify, trimmed, with bold and code as written", () => {
    const text = outcome([
      "**What you get:**",
      "",
      "- **A size per printer** in `printer.fontSize`, from 8 to 24,",
      "  chosen in the printer's settings.",
      "- Existing printers get 12.",
      "",
      "**How to verify:**",
      "",
      "- Set a printer to 20 and print.",
    ]);
    expect(whatYouGet(text)).toBe(
      "- **A size per printer** in `printer.fontSize`, from 8 to 24,\n  chosen in the printer's settings.\n- Existing printers get 12.",
    );
  });

  it("doesn't end at an indented all-bold continuation line or at a bold line with no colon", () => {
    const text = outcome([
      "**What you get:**",
      "",
      "- **The review's question card** offers",
      "  **Send & sign off**",
      "  beside Send.",
      "**Still part of it**",
      "- Another bullet.",
      "**How to verify:**",
      "- Press it.",
    ]);
    expect(whatYouGet(text)).toBe(
      "- **The review's question card** offers\n  **Send & sign off**\n  beside Send.\n**Still part of it**\n- Another bullet.",
    );
  });

  it("doesn't end at a label inside a code fence, and doesn't start at one", () => {
    const fenced = outcome([
      "```md",
      "**What you get:**",
      "- Not this.",
      "```",
      "",
      "**What you get:**",
      "",
      "- Shown:",
      "",
      "  ~~~~",
      "  **How to verify:**",
      "  ### Not a heading",
      "  ~~~",
      "  ~~~~",
      "- Still shown.",
      "",
      "**How to verify:**",
      "- Hidden.",
    ]);
    expect(whatYouGet(fenced)).toBe(
      "- Shown:\n\n  ~~~~\n  **How to verify:**\n  ### Not a heading\n  ~~~\n  ~~~~\n- Still shown.",
    );
    expect(whatYouGet(outcome(["```", "**What you get:**", "- Not this.", "```"]))).toBeNull();
  });

  it("takes the colon outside the bold and any case, and ends at a ### heading or the chapter's end", () => {
    expect(whatYouGet(outcome(["**WHAT you get**:", "- One.", "", "### Later", "- Two."]))).toBe("- One.");
    expect(whatYouGet(outcome(["  **What You Get:**  ", "- One.", "- Two."]))).toBe("- One.\n- Two.");
    expect(whatYouGet(outcome(["**What you get:**", "- Last."], ["", "# Appendix", "", "- Not this."]))).toBe("- Last.");
    expect(whatYouGet(outcome(["**What you get:**", "- One."], ["", "## Key decisions", "", "**How to verify:**"]))).toBe(
      "- One.",
    );
  });

  it("ends at a bold label with trailing spaces, but not at a bullet that starts with a bold label", () => {
    expect(whatYouGet(outcome(["**What you get:**", "- **Kept:** yes.", "- Two.", "**Out of scope:**   ", "- No."]))).toBe(
      "- **Kept:** yes.\n- Two.",
    );
  });

  it("is null for no text, no Outcome, no label, or a label with nothing after it", () => {
    expect(whatYouGet(null)).toBeNull();
    expect(whatYouGet("# T\n\n## Goals\n\n**What you get:**\n- Not the Outcome.")).toBeNull();
    expect(whatYouGet(outcome(["- A size per printer.", "", "**How to verify:**", "- Print."]))).toBeNull();
    expect(whatYouGet(outcome(["**What you get:**", "", "**How to verify:**", "- Print."]))).toBeNull();
    expect(whatYouGet(outcome(["**What you get:** inline words", "- One."]))).toBeNull();
  });
});

describe("howToVerify", () => {
  // docs/changelog/2026-12-23-each-bullet-says-who-checks-it.md
  it("reads who checks a bullet from its last words, and leaves it out of a bullet that doesn't say", () => {
    const spec = (text: string) => `# T\n\n## Outcome\n\n**How to verify:**\n\n- ${text}\n`;
    const by = (text: string) => howToVerify(spec(text))[0]!.by;
    expect(by("Open the page. Checked by: the tester.")).toBe("tester");
    expect(by("The 33rd is refused. Checked by: a test, `src/limits.test.ts`.")).toBe("test");
    expect(by("It holds. Checked by: unit test")).toBe("test");
    expect(by("Print a label.\n  **Checked by:** you.")).toBe("you");
    expect(by("Read “Checked by: you.” on the page. Checked by: the tester.")).toBe("tester");
    expect(by("Checked by: nobody.")).toBeUndefined();
    expect(howToVerify(spec("One."))[0]).toEqual({ markdown: "One.", key: "One.", lead: null });
  });

  const outcome = (body: string[], after: string[] = ["", "## Key decisions", "", "- **Per printer** (new)."]) =>
    ["# Bigger font", "", "Intro.", "", "## Outcome", "", "**What you get:**", "- Got.", "", ...body, ...after].join("\n");
  const keys = (text: string | null) => howToVerify(text).map((b) => b.key);

  it("keeps continuation lines and sub-bullets with their bullet", () => {
    const text = outcome([
      "**How to verify:**",
      "",
      "- One wraps",
      "  onto a second line.",
      "  - Sub a",
      "  - Sub b",
      "",
      "  A paragraph after a blank line.",
      "- Two.",
    ]);
    const bullets = howToVerify(text);
    expect(bullets.map((b) => b.markdown)).toEqual([
      "One wraps\nonto a second line.\n- Sub a\n- Sub b\n\nA paragraph after a blank line.",
      "Two.",
    ]);
    expect(bullets[0]?.key).toBe("One wraps onto a second line. - Sub a - Sub b A paragraph after a blank line.");
  });

  it("stops at the next bold label and at a heading", () => {
    expect(keys(outcome(["**How to verify:**", "- One.", "**Out of scope:**", "- No."]))).toEqual(["One."]);
    expect(keys(outcome(["**How to verify:**", "- One.", "### Later", "- No."]))).toEqual(["One."]);
    expect(keys(outcome(["**How to verify:**", "- One."]))).toEqual(["One."]);
  });

  it("keeps an indented fence and what's inside it in its bullet", () => {
    const text = outcome(["**How to verify:**", "- Run:", "  ```sh", "  - not a bullet", "  **Label:**", "  ```", "- Two."]);
    expect(howToVerify(text).map((b) => b.markdown)).toEqual(["Run:\n```sh\n- not a bullet\n**Label:**\n```", "Two."]);
  });

  it("takes the label with the colon outside the bold, in any case, and * 1. 2) + markers", () => {
    expect(keys(outcome(["**HOW to Verify**:", "* One.", "* Two."]))).toEqual([]);
    expect(keys(outcome(["**How to verify**:", "* One.", "* Two."]))).toEqual(["One.", "Two."]);
    expect(keys(outcome(["**How to verify:**", "1. One.", "2) Two.", "+ Three."]))).toEqual(["One.", "Two.", "Three."]);
  });

  it("reads a ## to ###### heading label too", () => {
    expect(keys(outcome(["### How to verify", "", "- One.", "- Two."]))).toEqual(["One.", "Two."]);
    expect(keys(outcome(["###### How to verify:", "- One."]))).toEqual(["One."]);
  });

  it("derives lead from a bold start, else null", () => {
    const bullets = howToVerify(outcome(["**How to verify:**", "- **Check on Windows:** it runs.", "- Plain words."]));
    expect(bullets.map((b) => b.lead)).toEqual(["Check on Windows", null]);
  });

  it("gives [] for no spec, no Outcome, no label, or no bullets", () => {
    expect(howToVerify(null)).toEqual([]);
    expect(howToVerify("# T\n\n## Goals\n\n**How to verify:**\n- One.")).toEqual([]);
    expect(howToVerify(outcome([]))).toEqual([]);
    expect(howToVerify(outcome(["**How to verify:**", "", "Just words."]))).toEqual([]);
  });

  // Fork semantics that differ from Martin's parser (8afeec3), kept on purpose: stored Try it ticks use these keys.
  it("fork semantics: a lead-in paragraph, an unindented fence and an indented label end or hide the list", () => {
    expect(keys(outcome(["**How to verify:**", "", "Lead-in paragraph, not a bullet.", "", "- One."]))).toEqual([]);
    expect(keys(outcome(["**How to verify:**", "- Run:", "```", "- x", "```", "- Two."]))).toEqual(["Run:"]);
    expect(keys(outcome(["  **How to verify:**  ", "1. One."]))).toEqual([]);
  });

  it("outcomeSection cuts at the next ## heading", () => {
    expect(outcomeSection("## Outcome\n- a\n\n## B\nx")).toBe("- a");
  });

  /** The old frontend outcomeParts bullet parsing, copied verbatim, keys only. */
  function oldKeys(text: string | null): string[] {
    const section = outcomeSection(text);
    if (section === null) return [];
    const BULLET = /^([-*+]|\d+[.)])[ \t]+/;
    const VERIFY_LABEL = /^(?:\*\*How to verify:?\*\*:?|#{2,6}[ \t]+How to verify:?)[ \t]*$/;
    const lines = section.split("\n");
    const label = lines.findIndex((line) => VERIFY_LABEL.test(line.trim()) && !/^\s/.test(line));
    const items: string[][] = [];
    let end = label === -1 ? 0 : label + 1;
    if (label !== -1) {
      for (; end < lines.length; end++) {
        const line = lines[end] ?? "";
        if (line.trim() === "") {
          if (items.length > 0) items[items.length - 1]?.push(line);
          continue;
        }
        const indented = /^[ \t]/.test(line);
        if (!indented && BULLET.test(line)) items.push([line.replace(BULLET, "")]);
        else if (indented && items.length > 0) items[items.length - 1]?.push(line.replace(/^(?: {1,2}|\t)/, ""));
        else if (indented && BULLET.test(line.trimStart())) items.push([line.trimStart().replace(BULLET, "")]);
        else break;
      }
    }
    return items.map((raw) => raw.map((l) => l.trim()).filter((l) => l !== "").join(" ")).filter((k) => k !== "");
  }

  it("gives the same keys as the old outcomeParts parsing", () => {
    const texts: (string | null)[] = [
      null,
      "## Outcome\n\n**How to verify:**\n\n- one\n\n- two\nlazy line\n- three",
      "## Outcome\n\n**How to verify**:\n\n- Put a card in Try it\n  with two lines.\n  - nested a\n  - nested b\n- next",
      "## Outcome\n\n**What you get:**\n\n- A\n\n### How to verify\n\n1. **Bold lead:** text\n2) Second\n\n## Next\n- no",
      "## Outcome\r\n\r\n**How to verify:**\r\n- a\r\n  b\r\n- c\r\n",
      "## Outcome\n**How to verify:**\n- Run:\n  ```sh\n  - x\n  ```\n\t- tabbed sub\n- last",
      "## Outcome\n\n**How to verify:**\n\n  - indented first\n  - indented second\n- third",
      outcome(["**How to verify:**", "- A.", "**Out of scope:**", "- B."]),
      "## Outcome\n\n- no label here",
    ];
    for (const t of texts) expect(keys(t)).toEqual(oldKeys(t));
  });
});
