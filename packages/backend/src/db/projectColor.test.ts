import { describe, expect, it } from "vitest";
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectColor, type ProjectIcon } from "@hive/shared";
import { isProjectColor, isProjectIcon, nextProjectColor, nextProjectIcon } from "./projectColor";

const ALL = PROJECT_COLORS.map((c) => c.id);

describe("nextProjectColor", () => {
  it("gives blue when no project has a color", () => {
    expect(nextProjectColor([])).toBe("blue");
  });

  it("gives the first free color in palette order", () => {
    expect(nextProjectColor(["blue"])).toBe("orange");
    expect(nextProjectColor(["orange", "blue"])).toBe("green");
    expect(nextProjectColor(["blue", "green", "orange", "pink"])).toBe("purple");
  });

  it("gives blue when all 8 are used once", () => {
    expect(nextProjectColor(ALL)).toBe("blue");
  });

  it("gives the least-used color once all are taken", () => {
    expect(nextProjectColor([...ALL, "blue"])).toBe("orange");
    expect(nextProjectColor([...ALL, ...ALL, "blue", "orange", "green", "purple", "pink", "amber", "slate"])).toBe("teal");
  });

  it("gives the earliest in palette order on a tie", () => {
    const taken: ProjectColor[] = [...ALL, "blue", "green", "slate"];
    expect(nextProjectColor(taken)).toBe("orange");
    expect(nextProjectColor([...ALL, "blue", "orange"])).toBe("green");
  });
});

describe("isProjectColor", () => {
  it("accepts only palette keys", () => {
    for (const id of ALL) expect(isProjectColor(id)).toBe(true);
    for (const value of ["Blue", "red", "#2563eb", "", null, undefined, 3]) expect(isProjectColor(value)).toBe(false);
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
