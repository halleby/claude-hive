import { describe, expect, it } from "vitest";
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectColor, type ProjectIcon } from "@hive/shared";
import { COLOR_ORDER, isProjectColor, isProjectIcon, nextProjectColor, nextProjectIcon } from "./projectColor";

const ALL = PROJECT_COLORS.map((c) => c.id);

describe("nextProjectColor", () => {
  it("gives blue when no project has a color", () => {
    expect(nextProjectColor([])).toBe("blue");
  });

  it("gives the first free color in the new projects' order", () => {
    expect(nextProjectColor(["blue"])).toBe("orange");
    expect(nextProjectColor(["orange", "blue"])).toBe("green");
    expect(nextProjectColor(["blue", "green", "orange", "pink"])).toBe("purple");
  });

  it("gives blue when all 28 are used once", () => {
    expect(nextProjectColor(ALL)).toBe("blue");
  });

  it("gives the least-used color once all are taken", () => {
    expect(nextProjectColor([...ALL, "blue"])).toBe("orange");
    expect(nextProjectColor([...ALL, ...ALL, "blue", "orange", "green", "purple", "pink", "amber", "slate"])).toBe("teal");
  });

  it("gives all 28 colors once before any repeats, colors that look apart first, and blue to the 29th", () => {
    const taken: ProjectColor[] = [];
    for (let i = 0; i < 28; i++) taken.push(nextProjectColor(taken));
    expect(taken).toEqual(COLOR_ORDER);
    expect([...taken].sort()).toEqual([...ALL].sort());
    expect(taken.slice(0, 16)).toEqual(["blue", "orange", "green", "purple", "pink", "teal", "amber", "slate", "indigo", "sky", "lime", "rose", "red", "brown", "mint", "gold"]);
    expect(nextProjectColor(taken)).toBe("blue");
    // A gap is filled before any color repeats.
    expect(nextProjectColor(taken.filter((c) => c !== "aqua"))).toBe("aqua");
  });

  it("gives the earliest in that order on a tie", () => {
    const taken: ProjectColor[] = [...ALL, "blue", "green", "slate"];
    expect(nextProjectColor(taken)).toBe("orange");
    expect(nextProjectColor([...ALL, "blue", "orange"])).toBe("green");
  });
});

describe("isProjectColor", () => {
  it("accepts each key added to the palette, and the ones before it", () => {
    for (const id of ["indigo", "sky", "lime", "rose", "red", "brown", "mint", "gold"]) expect(isProjectColor(id), id).toBe(true);
    for (const id of ["crimson", "coral", "rust", "mustard", "cyan", "aqua", "periwinkle", "violet", "lavender", "magenta", "sage", "stone"]) {
      expect(isProjectColor(id), id).toBe(true);
    }
    for (const value of ["Gold", "Crimson", "navy"]) expect(isProjectColor(value), value).toBe(false);
  });

  it("accepts only palette keys", () => {
    for (const id of ALL) expect(isProjectColor(id)).toBe(true);
    for (const value of ["Blue", "navy", "#2563eb", "", null, undefined, 3]) expect(isProjectColor(value)).toBe(false);
  });
});

const ICONS = PROJECT_ICONS.map((i) => i.id);

describe("nextProjectIcon", () => {
  it("gives anchor when no project has an icon", () => {
    expect(nextProjectIcon([])).toBe("anchor");
  });

  it("gives the first unused icon in PROJECT_ICONS order", () => {
    expect(nextProjectIcon([ICONS[0]!])).toBe(ICONS[1]);
    expect(nextProjectIcon([ICONS[1]!, ICONS[0]!])).toBe(ICONS[2]);
    expect(nextProjectIcon([ICONS[0]!, ICONS[2]!])).toBe(ICONS[1]);
  });

  it("gives the least-used icon once all are taken, earliest in order on a tie", () => {
    expect(nextProjectIcon(ICONS)).toBe(ICONS[0]);
    expect(nextProjectIcon([...ICONS, ICONS[0]!])).toBe(ICONS[1]);
    const taken: ProjectIcon[] = [...ICONS, ICONS[0]!, ICONS[1]!, ICONS[3]!];
    expect(nextProjectIcon(taken)).toBe(ICONS[2]);
  });
});

describe("isProjectIcon", () => {
  it("accepts only PROJECT_ICONS ids", () => {
    for (const id of ICONS) expect(isProjectIcon(id)).toBe(true);
    for (const value of ["Anchor", "crimson", "", null, undefined, 3, {}]) expect(isProjectIcon(value)).toBe(false);
  });
});
