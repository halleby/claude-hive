import { describe, expect, it } from "vitest";
import { dropIndex, followLive, moveInBand, moveTo, REORDER_HELP, spoken } from "./projectReorder";

describe("moveTo", () => {
  it("moves a project to the top, to the bottom and in between", () => {
    expect(moveTo(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moveTo(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(moveTo(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("gives back the same list for a move in place, out of range or of an unknown id", () => {
    const ids = ["a", "b", "c"];
    expect(moveTo(ids, "b", 1)).toBe(ids);
    expect(moveTo(ids, "c", 9)).toBe(ids);
    expect(moveTo(ids, "x", 0)).toBe(ids);
    expect(moveTo(ids, "a", -3)).toBe(ids);
  });
});

describe("dropIndex", () => {
  const others = [
    { id: "a", mid: 10 },
    { id: "b", mid: 50 },
  ];

  it("goes before the first heading whose middle is below the lifted copy's", () => {
    expect(dropIndex(0, others)).toBe(0);
    expect(dropIndex(9, others)).toBe(0);
    expect(dropIndex(11, others)).toBe(1);
    expect(dropIndex(49, others)).toBe(1);
    expect(dropIndex(51, others)).toBe(2);
  });

  it("stays above a heading until the copy's middle passes the heading's", () => {
    expect(dropIndex(10, others)).toBe(1);
    expect(dropIndex(50, others)).toBe(2);
  });

  it("is 0 with no other heading", () => {
    expect(dropIndex(100, [])).toBe(0);
  });
});

describe("followLive", () => {
  it("keeps the preview's order and puts a project added or shown again at the end", () => {
    expect(followLive(["c", "a", "b"], ["a", "b", "c", "d"], "c")).toEqual({
      order: ["c", "a", "b", "d"],
      movedGone: false,
    });
  });

  it("takes out a project removed or hidden", () => {
    expect(followLive(["c", "a", "b"], ["a", "c"], "c")).toEqual({ order: ["c", "a"], movedGone: false });
  });

  it("says when the moved project itself left", () => {
    expect(followLive(["c", "a", "b"], ["a", "b"], "c")).toEqual({ order: ["a", "b"], movedGone: true });
  });

  it("gives back the same preview when nothing changed but the order", () => {
    const preview = ["c", "a", "b"];
    expect(followLive(preview, ["a", "b", "c"], "c").order).toBe(preview);
  });
});

// Home's top level: two folders, then three loose projects (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md).
const bands: Record<string, string> = { F1: "folder", F2: "folder", a: "project", b: "project", c: "project" };
const bandOf = (key: string) => bands[key];

describe("moveInBand", () => {
  const preview = ["F1", "F2", "a", "b", "c"];

  it("moves a key only among its band's keys, and leaves the other band's keys in place", () => {
    expect(moveInBand(preview, "c", 0, bandOf)).toEqual(["F1", "F2", "c", "a", "b"]);
    expect(moveInBand(preview, "a", 2, bandOf)).toEqual(["F1", "F2", "b", "c", "a"]);
    expect(moveInBand(preview, "F2", 0, bandOf)).toEqual(["F2", "F1", "a", "b", "c"]);
  });

  it("can't move a project above the folders or a folder below the projects", () => {
    expect(moveInBand(preview, "a", -3, bandOf)).toEqual(preview);
    expect(moveInBand(preview, "F1", 9, bandOf)).toEqual(["F2", "F1", "a", "b", "c"]);
  });

  it("gives back the same array when nothing moves", () => {
    expect(moveInBand(preview, "b", 1, bandOf)).toBe(preview);
    expect(moveInBand(preview, "F1", 0, bandOf)).toBe(preview);
    expect(moveInBand(preview, "zz", 0, bandOf)).toBe(preview);
  });

  it("moves among every key when no key has a band", () => {
    expect(moveInBand(["a", "b", "c"], "c", 0, () => undefined)).toEqual(["c", "a", "b"]);
  });
});

describe("followLive with bands", () => {
  it("puts an added key at the end of its own band", () => {
    expect(followLive(["F1", "a", "b"], ["F1", "F2", "a", "b"], "a", bandOf).order).toEqual(["F1", "F2", "a", "b"]);
    expect(followLive(["F1", "b", "a"], ["F1", "a", "b", "c"], "a", bandOf).order).toEqual(["F1", "b", "a", "c"]);
  });

  it("puts a band that comes in where the shown keys have it", () => {
    expect(followLive(["a", "b"], ["F1", "a", "b"], "a", bandOf).order).toEqual(["F1", "a", "b"]);
  });

  it("takes out a key that left, and gives back the same preview when nothing changed", () => {
    expect(followLive(["F1", "F2", "b", "a"], ["F1", "a", "b"], "a", bandOf).order).toEqual(["F1", "b", "a"]);
    const preview = ["F2", "F1", "b", "a"];
    expect(followLive(preview, ["F1", "F2", "a", "b"], "a", bandOf).order).toBe(preview);
  });
});

describe("the spoken words", () => {
  it("are the spec's, word for word", () => {
    expect(REORDER_HELP).toBe(
      "Press Space to pick it up, the up and down arrows to move it, Space to drop it, and Escape to put it back.",
    );
    expect(spoken.pickedUp("flux", 2, 4)).toBe("Picked up flux, position 2 of 4.");
    expect(spoken.moved("flux", 3, 4)).toBe("flux, position 3 of 4.");
    expect(spoken.dropped("flux", 3, 4)).toBe("Dropped flux at position 3 of 4.");
    expect(spoken.back("flux", 2, 4)).toBe("flux is back at position 2 of 4.");
  });
});
