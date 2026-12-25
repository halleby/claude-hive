import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isWithin, parseHold, PhoneLockWatcher } from ".";

const at = (hours: number, minutes: number, day = 25) => new Date(2026, 11, day, hours, minutes, 20).getTime();
const label = (text: string) => `4321\r\n${text}`;

describe("parseHold", () => {
  it("reads the kit's owner file: the pid, the folder and the end", () => {
    const hold = parseHold(label("C:\\repo\\.claude\\worktrees\\size :: hold until 14:15"), at(14, 0))!;
    expect(hold).toMatchObject({ pid: 4321, folder: "C:\\repo\\.claude\\worktrees\\size", owner: false });
    expect(new Date(hold.until).getHours()).toBe(14);
    expect(new Date(hold.until).getMinutes()).toBe(15);
  });

  it("takes an end past midnight as the next day's, and one in this same minute as today's", () => {
    expect(new Date(parseHold(label("/r :: hold until 00:10"), at(23, 50))!.until).getDate()).toBe(26);
    expect(new Date(parseHold(label("/r :: hold until 14:00"), at(14, 0))!.until).getDate()).toBe(25);
  });

  it("knows the person's own hold", () => {
    expect(parseHold(label("/r :: hold until 14:15 :: owner"), at(14, 0))).toMatchObject({ folder: "/r", owner: true });
  });

  it("refuses what isn't a hold", () => {
    for (const text of ["", "4321", "x\n/r :: hold until 14:15", label("/r :: ./gradlew test"), label("/r :: hold until soon")]) {
      expect(parseHold(text, at(14, 0)), text).toBeNull();
    }
  });
});

describe("isWithin", () => {
  it("compares Windows paths without case, and keeps a sibling with the same start out", () => {
    expect(isWithin("c:\\Repo\\wt\\Size\\app", "C:/repo/wt/size", "win32")).toBe(true);
    expect(isWithin("C:\\repo\\wt\\size", "C:\\repo\\wt\\size\\", "win32")).toBe(true);
    expect(isWithin("C:\\repo\\wt\\size-2", "C:\\repo\\wt\\size", "win32")).toBe(false);
    expect(isWithin("C:\\repo", "C:\\repo\\wt\\size", "win32")).toBe(false);
    expect(isWithin("D:\\repo\\wt\\size", "C:\\repo\\wt\\size", "win32")).toBe(false);
    expect(isWithin("/r/Size", "/r/size", "linux")).toBe(false);
    expect(isWithin("/r/size/..app", "/r/size", "linux")).toBe(true);
  });
});

describe("PhoneLockWatcher", () => {
  let root: string;
  let clock: number;
  let live: boolean;
  const file = () => join(root, "phone", "owner");
  const hold = (text: string, writtenAt = at(14, 0)) => {
    mkdirSync(join(root, "phone"), { recursive: true });
    writeFileSync(file(), label(text));
    utimesSync(file(), writtenAt / 1000, writtenAt / 1000);
  };
  const watcher = () => new PhoneLockWatcher({ env: { CLAU_BUILD_SLOTS: root }, now: () => clock, alive: () => live });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "phone-lock-"));
    clock = at(14, 1);
    live = true;
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("follows a hold from its start to its release, and says each change once", () => {
    const lock = watcher();
    const changed = vi.fn();
    lock.onChange(changed);
    lock.look();
    expect(lock.holder()).toBeNull();
    hold("/r/size :: hold until 14:15");
    lock.look();
    lock.look();
    expect(lock.holder()).toBe("/r/size");
    expect(changed).toHaveBeenCalledTimes(1);
    rmSync(join(root, "phone"), { recursive: true });
    lock.look();
    expect(lock.holder()).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("reads a file left by a killed holder as no hold: its pid is gone, or the end has passed", () => {
    hold("/r/size :: hold until 14:15");
    const lock = watcher();
    live = false;
    lock.look();
    expect(lock.holder()).toBeNull();
    live = true;
    lock.look();
    expect(lock.holder()).toBe("/r/size");
    clock = at(14, 18);
    lock.look();
    expect(lock.holder()).toBeNull();
  });

  it("gives the person's own hold to no card", () => {
    hold("/r/size :: hold until 14:15 :: owner");
    const lock = watcher();
    lock.look();
    expect(lock.holder()).toBeNull();
  });
});
