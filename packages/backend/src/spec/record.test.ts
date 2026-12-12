import { describe, expect, it } from "vitest";
import { MARKED_DONE_SAID, hasRecordLine, recordLine, verifierSaid, withRecordLine } from "./record";

const LINE = "- 2026-12-11 14:03 UTC · Publish it · https://x.test/a · Verifier: The page's version is 2.";

describe("recordLine", () => {
  it("writes the fixed form, in UTC to the minute", () => {
    expect(recordLine({
      at: "2026-12-11T15:03:59.999+01:00",
      step: "Publish the draft to the review page",
      link: "https://claude.ai/artifact/Qm3x7Rk2vB",
      said: "Verifier: The page's version is 1797016420-6c64.",
    })).toBe(
      "- 2026-12-11 14:03 UTC · Publish the draft to the review page · https://claude.ai/artifact/Qm3x7Rk2vB · " +
      "Verifier: The page's version is 1797016420-6c64.",
    );
  });

  it("drops a link's query string and fragment, and says no link for none", () => {
    const at = "2026-12-11T14:03:00Z";
    expect(recordLine({ at, step: "S", link: "https://x.test/a?sig=secret&x=1", said: "s" })).toContain(" · https://x.test/a · ");
    expect(recordLine({ at, step: "S", link: "https://x.test/a#token=1", said: "s" })).toContain(" · https://x.test/a · ");
    expect(recordLine({ at, step: "S", link: null, said: "s" })).toContain(" · no link · ");
    expect(recordLine({ at, step: "S", link: "?only=query", said: "s" })).toContain(" · no link · ");
    expect(recordLine({ at, step: "S", link: "https://me:t0ken@x.test/a?b=1", said: "s" })).toContain(" · https://x.test/a · ");
    expect(recordLine({ at, step: "S", link: "Sent folder, mail 42", said: "s" })).toContain(" · Sent folder, mail 42 · ");
  });

  it("collapses line breaks and runs of spaces in every part", () => {
    expect(recordLine({ at: "2026-12-11T14:03:00Z", step: "Publish\n  it", link: " https://x.test/a\r\n", said: "Verifier:  a\nb" }))
      .toBe("- 2026-12-11 14:03 UTC · Publish it · https://x.test/a · Verifier: a b");
  });

  it("says what the verifier found, or found., and Mark it done's words", () => {
    expect(verifierSaid(["The page's version is 2.", "Its banner is new."])).toBe("Verifier: The page's version is 2.");
    expect(verifierSaid([])).toBe("Verifier: found.");
    expect(verifierSaid(["  "])).toBe("Verifier: found.");
    expect(MARKED_DONE_SAID).toBe("Marked done by you. No read-back ran.");
  });
});

describe("withRecordLine", () => {
  it("makes a file with the card's title when there's none", () => {
    expect(withRecordLine(null, LINE, "Review page")).toBe(`# Review page\n\n## Steps run\n\n${LINE}\n`);
  });

  it("adds the section at the end of any other file", () => {
    expect(withRecordLine("# Spec\n\nText.\n", LINE, "T")).toBe(`# Spec\n\nText.\n\n## Steps run\n\n${LINE}\n`);
    expect(withRecordLine("# Spec\n\nText.", LINE, "T")).toBe(`# Spec\n\nText.\n\n## Steps run\n\n${LINE}\n`);
    expect(withRecordLine("# Spec\n\nText.\n\n\n", LINE, "T")).toBe(`# Spec\n\nText.\n\n## Steps run\n\n${LINE}\n`);
  });

  it("adds the line after the section's last line, and leaves the earlier lines as they are", () => {
    const first = withRecordLine("# Spec\n\nText.\n", LINE, "T");
    const second = "- 2026-12-11 15:00 UTC · Deploy · no link · Verifier: found.";
    expect(withRecordLine(first, second, "T")).toBe(`# Spec\n\nText.\n\n## Steps run\n\n${LINE}\n${second}\n`);
    expect(withRecordLine("## Steps run\n\n- a\n\n\n", LINE, "T")).toBe(`## Steps run\n\n- a\n${LINE}\n\n\n`);
    expect(withRecordLine("## Steps run\n\n- a", LINE, "T")).toBe(`## Steps run\n\n- a\n${LINE}`);
  });

  it("ends the section at the next heading", () => {
    const text = "# Changelog\n\n## Steps run\n\n- a\n\n### Kept inside\n\n- b\n\n## Detail\n\n- c\n";
    expect(withRecordLine(text, LINE, "T"))
      .toBe(`# Changelog\n\n## Steps run\n\n- a\n\n### Kept inside\n\n- b\n${LINE}\n\n## Detail\n\n- c\n`);
    expect(withRecordLine("## Steps run\n\n## Detail\n", LINE, "T")).toBe(`## Steps run\n\n${LINE}\n\n## Detail\n`);
  });

  it("ignores a heading inside a code fence", () => {
    const text = "# Spec\n\n```markdown\n## Steps run\n```\n";
    expect(withRecordLine(text, LINE, "T")).toBe(`${text}\n## Steps run\n\n${LINE}\n`);
  });

  it("keeps a \\r\\n file's line ending", () => {
    expect(withRecordLine("# Spec\r\n\r\nText.\r\n", LINE, "T")).toBe(`# Spec\r\n\r\nText.\r\n\r\n## Steps run\r\n\r\n${LINE}\r\n`);
    expect(withRecordLine("## Steps run\r\n\r\n- a\r\n", LINE, "T")).toBe(`## Steps run\r\n\r\n- a\r\n${LINE}\r\n`);
  });
});

describe("hasRecordLine", () => {
  it("finds the exact line", () => {
    expect(hasRecordLine(`## Steps run\r\n\r\n${LINE}\r\n`, LINE)).toBe(true);
    expect(hasRecordLine("## Steps run\n\n- other\n", LINE)).toBe(false);
    expect(hasRecordLine(null, LINE)).toBe(false);
  });
});
