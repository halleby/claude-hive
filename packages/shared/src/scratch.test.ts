import { describe, expect, it } from "vitest";
import { filesMadeLine, isScratchImage, scratchDeleteLine, scratchMoreLine } from "./scratch";

const listing = (n: number, more = 0, stopped = false) => ({
  files: Array.from({ length: n }, (_, i) => ({ path: `${i}.txt`, bytes: 1, modifiedAt: "2026-12-24T00:00:00.000Z" })), more, stopped,
});

describe("scratch files", () => {
  it("shows a picture by its name, whatever its case", () => {
    for (const path of ["a.svg", "b/c.PNG", "d.jpeg", "e.jpg", "f.gif", "g.webp"]) expect(isScratchImage(path), path).toBe(true);
    for (const path of ["a.html", "png", "a.png.txt", "a.pdf"]) expect(isScratchImage(path), path).toBe(false);
  });

  it("says how many files go with a chat", () => {
    expect(scratchDeleteLine(listing(0))).toBe("");
    expect(scratchDeleteLine(listing(1))).toBe("Its 1 file is deleted too.");
    expect(scratchDeleteLine(listing(500, 700))).toBe("Its 1,200 files are deleted too.");
    expect(scratchDeleteLine(listing(500, 1400, true))).toBe("Its 1,900+ files are deleted too.");
  });

  it("says what a cut list left out, and what a silent turn made", () => {
    expect(scratchMoreLine(listing(3))).toBe("");
    expect(scratchMoreLine(listing(500, 3))).toBe("and 3 more");
    expect(scratchMoreLine(listing(500, 1500, true))).toBe("and 1,500+ more");
    expect(filesMadeLine(1)).toBe("Made or changed 1 file.");
    expect(filesMadeLine(2)).toBe("Made or changed 2 files.");
  });
});
