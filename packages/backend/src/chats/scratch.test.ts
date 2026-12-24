import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changedPaths, insideScratch, listScratch, resolveScratch, sameListing } from "./scratch";

describe("a chat's scratch folder", () => {
  let root: string;
  let dir: string;
  const write = (path: string, text = "x") => {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  /** A folder link: a junction on Windows, which needs no rights. */
  const linkFolder = (target: string, path: string) => symlinkSync(target, path, "junction");

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "hive-scratch-"));
    dir = join(root, "chats", "one");
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, "secret"));
    writeFileSync(join(root, "secret", "key.txt"), "secret");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("lists its files by path, and leaves out links, dot names and what a tool installs", () => {
    for (const path of ["b.svg", "a/deep/c.txt", ".env", ".git/config", "node_modules/x/i.js", "venv/a.py", "p/__pycache__/a.pyc"]) write(path);
    linkFolder(join(root, "secret"), join(dir, "out"));
    const { files, stopped } = listScratch(dir);
    expect(files.map((f) => f.path)).toEqual(["a/deep/c.txt", "b.svg"]);
    expect(files[0]).toMatchObject({ bytes: 1, modifiedAt: expect.stringMatching(/^20/) });
    expect(stopped).toBe(false);
    expect(listScratch(join(root, "none"))).toEqual({ files: [], stopped: false });
  });

  it("stops after so many names, folders with nothing in them too", () => {
    for (let i = 0; i < 6; i++) write(`${i}.txt`);
    expect(listScratch(dir, 4)).toMatchObject({ files: { length: 4 }, stopped: true });
    expect(listScratch(dir, 6)).toMatchObject({ files: { length: 6 }, stopped: false });
    for (let i = 0; i < 6; i++) mkdirSync(join(dir, "empty", String(i)), { recursive: true });
    expect(listScratch(dir, 9).stopped).toBe(true);
  });

  it("tells what is new or changed, and not what is gone", () => {
    for (const path of ["same.txt", "longer.txt", "touched.txt", "gone.txt"]) write(path);
    const before = listScratch(dir);
    expect(sameListing(before, listScratch(dir))).toBe(true);
    write("longer.txt", "xx");
    write("new.txt");
    utimesSync(join(dir, "touched.txt"), new Date(), new Date(Date.now() + 60_000));
    rmSync(join(dir, "gone.txt"));
    const after = listScratch(dir);
    expect(changedPaths(before.files, after.files)).toEqual(["longer.txt", "new.txt", "touched.txt"]);
    expect(sameListing(before, after)).toBe(false);
  });

  it("gives a file in it, and nothing else", () => {
    write("a b/c.svg");
    write(".env");
    linkFolder(join(root, "secret"), join(dir, "out"));
    linkFolder(join(dir, "a b"), join(dir, "in"));
    expect(resolveScratch(dir, "a b/c.svg")?.file).toBe(join("a b", "c.svg"));
    expect(resolveScratch(dir, "in/c.svg")?.file).toBe(join("a b", "c.svg"));
    for (const path of [
      "", ".", "..", "../../secret/key.txt", "a b/../../one/a b/c.svg", "a b\\c.svg", "/a b/c.svg", "a b//c.svg", ".env", "out/key.txt",
      "a b", "a b/c.svg:stream", "a b/c.svg::$DATA", "none.txt", "a b/c.svg\0",
    ]) expect(resolveScratch(dir, path), path).toBeNull();
    expect(resolveScratch(join(root, "none"), "a.txt")).toBeNull();
  });

  it("knows a path a tool may write: new files too, and never through a link that leads out", () => {
    write("a.txt");
    linkFolder(join(root, "secret"), join(dir, "out"));
    for (const path of ["a.txt", "new/deep/b.txt", "x/../b.txt"]) expect(insideScratch(dir, root, join(dir, path)), path).toBe(true);
    expect(insideScratch(dir, root, "chats/one/b.txt")).toBe(true);
    for (const path of [
      dir, join(dir, "..", "two", "b.txt"), `${dir}x`, join(dir, "out", "new.txt"), join(dir, "out", "key.txt"), "b.txt", join(dir, "new.txt:stream"),
    ]) expect(insideScratch(dir, root, path), path).toBe(false);
    // A link to a folder that isn't there: a write would make the file where it points.
    linkFolder(join(root, "later"), join(dir, "dangling"));
    expect(insideScratch(dir, root, join(dir, "dangling", "b.txt"))).toBe(false);
  });

  it.runIf(process.platform === "win32")("knows its folder in any case, as Windows does", () => {
    expect(insideScratch(dir, root, join(dir.toUpperCase(), "b.txt"))).toBe(true);
  });
});
