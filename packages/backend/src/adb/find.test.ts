import { describe, expect, it } from "vitest";
import { adbPort, findAdb } from "./find";

/** An `exists` that knows only these paths. */
const only = (...paths: string[]) => (path: string) => paths.includes(path);

describe("findAdb", () => {
  it("finds adb.exe on PATH on Windows, whatever the variable's case", () => {
    const env = { Path: "C:\\Windows;\"C:\\Tools\\platform-tools\";", LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" };
    expect(findAdb(env, "win32", only("C:\\Tools\\platform-tools\\adb.exe"))).toBe("C:\\Tools\\platform-tools\\adb.exe");
  });

  it("finds adb on PATH elsewhere, split on colons", () => {
    expect(findAdb({ PATH: "/usr/bin:/opt/android/platform-tools" }, "darwin", only("/opt/android/platform-tools/adb")))
      .toBe("/opt/android/platform-tools/adb");
  });

  it("looks in ANDROID_HOME, then ANDROID_SDK_ROOT, then the SDK's default folder", () => {
    const env = {
      PATH: "C:\\Windows",
      ANDROID_HOME: "D:\\Sdk",
      ANDROID_SDK_ROOT: "E:\\Sdk",
      LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
    };
    const home = "D:\\Sdk\\platform-tools\\adb.exe";
    const root = "E:\\Sdk\\platform-tools\\adb.exe";
    const local = "C:\\Users\\me\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe";
    expect(findAdb(env, "win32", only(home, root, local))).toBe(home);
    expect(findAdb(env, "win32", only(root, local))).toBe(root);
    expect(findAdb(env, "win32", only(local))).toBe(local);
    expect(findAdb({ HOME: "/Users/me" }, "darwin", only("/Users/me/Library/Android/sdk/platform-tools/adb")))
      .toBe("/Users/me/Library/Android/sdk/platform-tools/adb");
    expect(findAdb({ HOME: "/home/me" }, "linux", only("/home/me/Android/Sdk/platform-tools/adb")))
      .toBe("/home/me/Android/Sdk/platform-tools/adb");
  });

  it("gives null when adb is nowhere", () => {
    expect(findAdb({ PATH: "C:\\Windows", LOCALAPPDATA: "C:\\L" }, "win32", only())).toBeNull();
    expect(findAdb({}, "darwin", only())).toBeNull();
  });
});

describe("adbPort", () => {
  it("honours ANDROID_ADB_SERVER_PORT when it is a port, else 5037", () => {
    expect(adbPort({ ANDROID_ADB_SERVER_PORT: "5038" })).toBe(5038);
    expect(adbPort({})).toBe(5037);
    expect(adbPort({ ANDROID_ADB_SERVER_PORT: "" })).toBe(5037);
    expect(adbPort({ ANDROID_ADB_SERVER_PORT: "abc" })).toBe(5037);
    expect(adbPort({ ANDROID_ADB_SERVER_PORT: "70000" })).toBe(5037);
    expect(adbPort({ ANDROID_ADB_SERVER_PORT: "0" })).toBe(5037);
  });
});
