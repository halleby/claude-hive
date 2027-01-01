// Settings' Icon style (docs/changelog/2027-01-01-icon-style-choice.md). The sets are this computer's own and never
// in the repo, so every set below is made up here.
import { describe, expect, it, vi } from "vitest";
import { iconMarkup, pickStyledMarkup, projectIcon, styledIconMarkup, styledProjectIcon } from "./icons";
import { availableIconStyles, createIconStyleStore, ICON_STYLE_KEY, ICON_STYLES, type IconStyleSet } from "./iconStyle";

const solid: IconStyleSet = {
  icons: { hammer: "<path d='solid hammer'/>", "list-ordered": "<path d='solid list'/>", "navigation.next": "<path d='solid next'/>" },
  projects: { cat: { markup: "<path d='solid cat'/>", left: 0.5 } },
};

/** A storage that holds one browser's choices. */
function storage(initial: Record<string, string> = {}) {
  const held = new Map(Object.entries(initial));
  return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value) };
}

/** Lets the promises a pick started settle. */
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("the icon styles", () => {
  it("are Standard first, then Pikaicons' five", () => {
    expect(ICON_STYLES.map((entry) => entry.style)).toEqual(["standard", "stroke", "solid", "duo-stroke", "duo-solid", "contrast"]);
  });

  it("are not offered by the tests, which never read pika/: Settings shows no choice on a fresh clone either", () => {
    expect(availableIconStyles).toEqual([]);
  });
});

describe("createIconStyleStore", () => {
  it("offers Standard and each style it has a set for, in Settings' order, and nothing when it has none", () => {
    const store = createIconStyleStore({ contrast: async () => solid, solid: async () => solid }, () => storage());
    expect(store.available.map((entry) => entry.style)).toEqual(["standard", "solid", "contrast"]);
    expect(createIconStyleStore({}, () => storage()).available).toEqual([]);
  });

  it("starts as Standard, with no set", () => {
    const store = createIconStyleStore({ solid: async () => solid }, () => storage());
    expect(store.current()).toEqual({ style: "standard", set: null });
  });

  it("keeps a pick in the browser, and hands out its set once it is here", async () => {
    const kept = storage();
    const store = createIconStyleStore({ solid: async () => solid }, () => kept);
    const heard = vi.fn();
    store.subscribe(heard);
    store.pick("solid");
    expect(kept.getItem(ICON_STYLE_KEY)).toBe("solid");
    // Until the set is here, the page draws as Standard does, under the style's name
    expect(store.current()).toEqual({ style: "solid", set: null });
    await settle();
    expect(store.current()).toEqual({ style: "solid", set: solid });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("reads the kept style at the first read, and fetches its set once", async () => {
    const load = vi.fn(async () => solid);
    const store = createIconStyleStore({ solid: load }, () => storage({ [ICON_STYLE_KEY]: "solid" }));
    expect(store.current().style).toBe("solid");
    await settle();
    expect(store.current().set).toBe(solid);
    store.pick("standard");
    store.pick("solid");
    expect(store.current().set).toBe(solid);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reads a kept style it has no set for, and a value that is no style, as Standard", () => {
    expect(createIconStyleStore({}, () => storage({ [ICON_STYLE_KEY]: "solid" })).current().style).toBe("standard");
    expect(createIconStyleStore({ solid: async () => solid }, () => storage({ [ICON_STYLE_KEY]: "sparkly" })).current().style).toBe("standard");
  });

  it("drops a set that arrives after another style was picked", async () => {
    let arrive: (set: IconStyleSet) => void = () => {};
    const store = createIconStyleStore({ solid: () => new Promise((done) => (arrive = done)) }, () => storage());
    store.pick("solid");
    store.pick("standard");
    arrive(solid);
    await settle();
    expect(store.current()).toEqual({ style: "standard", set: null });
  });

  it("stays on the page's own drawings when a set can't be read, or the storage refuses", async () => {
    const refusing = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    const store = createIconStyleStore({ solid: async () => { throw new Error("gone"); } }, () => refusing);
    expect(store.current().style).toBe("standard");
    store.pick("solid");
    await settle();
    expect(store.current()).toEqual({ style: "solid", set: null });
  });
});

describe("an icon in a style", () => {
  it("is the set's drawing for the id, then for its file, then the icon as it is without a set", () => {
    expect(styledIconMarkup("lanes.build", solid)).toBe("<path d='solid hammer'/>");
    expect(styledIconMarkup("navigation.next", solid)).toBe("<path d='solid next'/>");
    expect(styledIconMarkup("lanes.plan", solid)).toBe("<path d='solid list'/>");
    // Pikaicons hasn't drawn every icon in every style: one the set leaves out stays as it is
    expect(styledIconMarkup("navigation.menu", solid)).toBe(iconMarkup("navigation.menu"));
    expect(styledIconMarkup("lanes.build", null)).toBe(iconMarkup("lanes.build"));
  });

  it("keeps an id's own drawing when the set has only its file's: the id stays apart from the ids that share the file", () => {
    const own = new Map([["navigation.next", "<path d='own next'/>"]]);
    const onlyTheFile = { "list-ordered": "<path d='solid list'/>" };
    expect(pickStyledMarkup("navigation.next", "list-ordered", onlyTheFile, own)).toBeUndefined();
    // An id with no drawing of its own takes the set's drawing of its file
    expect(pickStyledMarkup("lanes.plan", "list-ordered", onlyTheFile, own)).toBe("<path d='solid list'/>");
    expect(pickStyledMarkup("navigation.next", "list-ordered", onlyTheFile, new Map())).toBe("<path d='solid list'/>");
    // The set's drawing for the id itself always wins
    expect(pickStyledMarkup("navigation.next", "list-ordered", solid.icons, own)).toBe("<path d='solid next'/>");
  });

  it("is the set's project icon with that drawing's own ink edge, then the project icon as it is", () => {
    expect(styledProjectIcon("cat", solid)).toEqual({ markup: "<path d='solid cat'/>", left: 0.5 });
    expect(styledProjectIcon("dog", solid)).toEqual(projectIcon("dog"));
    expect(styledProjectIcon("cat", null)).toEqual(projectIcon("cat"));
  });
});
