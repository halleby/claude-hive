import { describe, expect, it } from "vitest";
import { folderAt, foldersFirst, homeUnits, projectFolders, unitOrderToProjectIds } from "./projectFolders";

// docs/specs/2026-12-06-project-folders-on-home.md, Finding folders.
const p = (id: string, path: string) => ({ id, path });

describe("projectFolders", () => {
  it("finds clau-apps as one folder from Windows paths, beside a project straight in its parent", () => {
    const { folders, folderOf } = projectFolders([
      p("hive", "C:\\code\\claude-hive"),
      p("a", "C:\\code\\clau-apps\\a"),
      p("b", "C:\\code\\clau-apps\\b"),
      p("c", "C:\\code\\clau-apps\\c\\"),
    ]);
    expect(folders).toEqual([
      { key: "folder:c:/code/clau-apps", name: "clau-apps", address: "clau-apps", projectIds: ["a", "b", "c"] },
    ]);
    expect(folderOf.get("b")?.name).toBe("clau-apps");
    expect(folderOf.has("hive")).toBe(false);
  });

  it("finds it from POSIX paths too, and matches parents without case", () => {
    const { folders } = projectFolders([
      p("hive", "/Users/me/code/claude-hive"),
      p("a", "/Users/me/code/Clau-Apps/a"),
      p("b", "/users/me/CODE/clau-apps/b"),
    ]);
    expect(folders).toHaveLength(1);
    expect(folders[0]).toMatchObject({ key: "folder:/users/me/code/clau-apps", name: "Clau-Apps", projectIds: ["a", "b"] });
  });

  it("reads `/` and `\\` alike in one path", () => {
    const { folders } = projectFolders([p("hive", "C:/code/claude-hive"), p("a", "C:\\code\\apps\\a"), p("b", "C:/code/apps/b")]);
    expect(folders.map((f) => f.name)).toEqual(["apps"]);
  });

  it("is no folder when its parent holds no project straight in it", () => {
    const { folders } = projectFolders([p("a", "C:\\code\\clau-apps\\a"), p("b", "C:\\code\\clau-apps\\b")]);
    expect(folders).toEqual([]);
  });

  it("is no folder with only one project in it", () => {
    const { folders } = projectFolders([p("hive", "C:\\code\\claude-hive"), p("a", "C:\\code\\clau-apps\\a")]);
    expect(folders).toEqual([]);
  });

  it("makes clau-apps\\games with 2 projects a folder of its own at the top level, with no nesting", () => {
    const { folders, folderOf } = projectFolders([
      p("hive", "C:\\code\\claude-hive"),
      p("a", "C:\\code\\clau-apps\\a"),
      p("b", "C:\\code\\clau-apps\\b"),
      p("g1", "C:\\code\\clau-apps\\games\\g1"),
      p("g2", "C:\\code\\clau-apps\\games\\g2"),
    ]);
    expect(folders.map((f) => [f.name, f.projectIds])).toEqual([
      ["clau-apps", ["a", "b"]],
      ["games", ["g1", "g2"]],
    ]);
    expect(folderOf.get("g1")?.name).toBe("games");
  });

  it("gives two folders that share a name their full paths as addresses", () => {
    const { folders } = projectFolders([
      p("x", "C:\\one\\x"),
      p("a", "C:\\one\\apps\\a"),
      p("b", "C:\\one\\apps\\b"),
      p("y", "D:\\two\\y"),
      p("c", "D:\\two\\Apps\\c"),
      p("d", "D:\\two\\Apps\\d"),
    ]);
    expect(folders.map((f) => f.address)).toEqual(["C:\\one\\apps", "D:\\two\\Apps"]);
  });
});

describe("homeUnits", () => {
  const projects = [
    p("hive", "C:\\code\\claude-hive"),
    p("a", "C:\\code\\clau-apps\\a"),
    p("flux", "C:\\code\\flux"),
    p("b", "C:\\code\\clau-apps\\b"),
    p("c", "C:\\code\\clau-apps\\c"),
  ];
  const folders = projectFolders(projects);

  it("places a folder at its first project's place, holding all its projects in their order", () => {
    const units = homeUnits(projects, folders, () => true);
    expect(units.map((u) => [u.key, u.projectIds])).toEqual([
      ["hive", ["hive"]],
      ["folder:c:/code/clau-apps", ["a", "b", "c"]],
      ["flux", ["flux"]],
    ]);
    expect(units.every((u) => u.shows)).toBe(true);
  });

  it("shows a folder while any of its projects shows, holding only the shown ones", () => {
    const units = homeUnits(projects, folders, (id) => id !== "a" && id !== "c");
    const folder = units.find((u) => u.kind === "folder")!;
    expect(folder.shows).toBe(true);
    expect(folder.shownIds).toEqual(["b"]);
    expect(folder.projectIds).toEqual(["a", "b", "c"]);
  });

  it("drops a folder when all its projects are hidden", () => {
    const units = homeUnits(projects, folders, (id) => !["a", "b", "c"].includes(id));
    expect(units.find((u) => u.kind === "folder")!.shows).toBe(false);
    expect(units.filter((u) => u.shows).map((u) => u.key)).toEqual(["hive", "flux"]);
  });
});

describe("foldersFirst", () => {
  const projects = [
    p("hive", "C:\\code\\claude-hive"),
    p("a", "C:\\code\\clau-apps\\a"),
    p("flux", "C:\\code\\flux"),
    p("b", "C:\\code\\clau-apps\\b"),
    p("x", "C:\\code\\games\\x"),
    p("y", "C:\\code\\games\\y"),
    p("zap", "C:\\code\\zap"),
  ];
  const folders = projectFolders(projects);

  it("puts the folder units first and keeps each kind's own order", () => {
    const units = foldersFirst(homeUnits(projects, folders, () => true));
    expect(units.map((u) => u.key)).toEqual([
      "folder:c:/code/clau-apps",
      "folder:c:/code/games",
      "hive",
      "flux",
      "zap",
    ]);
  });

  it("leaves the units it was given as they are, and keeps a list with one kind in its order", () => {
    const units = homeUnits(projects, folders, () => true);
    const keys = units.map((u) => u.key);
    foldersFirst(units);
    expect(units.map((u) => u.key)).toEqual(keys);
    const loose = units.filter((u) => u.kind === "project");
    expect(foldersFirst(loose).map((u) => u.key)).toEqual(["hive", "flux", "zap"]);
  });
});

describe("unitOrderToProjectIds", () => {
  const projects = [
    p("hive", "C:\\code\\claude-hive"),
    p("a", "C:\\code\\clau-apps\\a"),
    p("flux", "C:\\code\\flux"),
    p("b", "C:\\code\\clau-apps\\b"),
    p("hidden", "C:\\code\\hidden"),
    p("c", "C:\\code\\clau-apps\\c"),
  ];
  const folders = projectFolders(projects);
  const key = "folder:c:/code/clau-apps";

  it("expands a moved folder to every project id, its projects side by side in their order, hidden ones too", () => {
    const units = homeUnits(projects, folders, (id) => id !== "b" && id !== "hidden");
    expect(unitOrderToProjectIds(units, [key, "hive", "flux"])).toEqual(["a", "b", "c", "hive", "flux", "hidden"]);
  });

  it("keeps a fully hidden unit in its slot", () => {
    const units = homeUnits(projects, folders, (id) => id !== "hidden");
    expect(unitOrderToProjectIds(units, ["flux", key, "hive"])).toEqual(["flux", "a", "b", "c", "hive", "hidden"]);
    const hiddenFirst = homeUnits([projects[4]!, ...projects.filter((x) => x.id !== "hidden")], folders, (id) => id !== "hidden");
    expect(unitOrderToProjectIds(hiddenFirst, ["flux", "hive", key])).toEqual(["hidden", "flux", "hive", "a", "b", "c"]);
  });

  it("names every project once, even when the order given is unchanged", () => {
    const units = homeUnits(projects, folders, () => true);
    const ids = unitOrderToProjectIds(units, ["hive", key, "flux", "hidden"]);
    expect(ids).toEqual(["hive", "a", "b", "c", "flux", "hidden"]);
  });
});

describe("folderAt", () => {
  const projects = [p("hive", "C:\\code\\claude-hive"), p("a", "C:\\code\\clau-apps\\a"), p("b", "C:\\code\\clau-apps\\b")];
  const units = homeUnits(projects, projectFolders(projects), () => true);

  it("finds a folder by its address, without case", () => {
    expect(folderAt(units, "clau-apps")?.key).toBe("folder:c:/code/clau-apps");
    expect(folderAt(units, "Clau-Apps")?.key).toBe("folder:c:/code/clau-apps");
  });

  it("finds nothing for no address, an unknown one, or a project's name", () => {
    expect(folderAt(units, null)).toBeNull();
    expect(folderAt(units, "nope")).toBeNull();
    expect(folderAt(units, "hive")).toBeNull();
  });
});
