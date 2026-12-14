import { describe, expect, it } from "vitest";
import { NO_ADB, adbLabel, adbLines, type AdbDevice, type AdbStatus } from "./adb";

const status = (devices: AdbDevice[], error: string | null = null): AdbStatus => ({
  found: true,
  settled: true,
  devices,
  error,
});

const usb: AdbDevice = { serial: "R5CT1234ABC", state: "device", transport: "usb", model: "Pixel 7" };
const wireless: AdbDevice = {
  serial: "adb-R5CT1234ABC-x1y2z3._adb-tls-connect._tcp",
  state: "device",
  transport: "wireless",
  model: "Pixel 7",
};
const emulator: AdbDevice = { serial: "emulator-5554", state: "device", transport: "emulator", model: "sdk_gphone64_x86_64" };

describe("adb words", () => {
  it("says No phone for no device", () => {
    expect(adbLabel(status([]))).toBe("No phone");
    expect(adbLines(status([]))).toEqual(["adb lists no device."]);
  });

  it("names one device by its transport, and the tooltip names its model", () => {
    expect(adbLabel(status([usb]))).toBe("Phone · USB");
    expect(adbLabel(status([wireless]))).toBe("Phone · Wireless");
    expect(adbLabel(status([emulator]))).toBe("Emulator");
    expect(adbLines(status([usb]))).toEqual(["Pixel 7 · USB"]);
    expect(adbLines(status([emulator]))).toEqual(["sdk_gphone64_x86_64 · Emulator"]);
  });

  it("gives the serial when adb gives no model", () => {
    expect(adbLines(status([{ ...usb, model: null }]))).toEqual(["R5CT1234ABC · USB"]);
  });

  it("counts two or more devices, with one tooltip line each", () => {
    expect(adbLabel(status([wireless, emulator]))).toBe("2 phones");
    expect(adbLabel(status([usb, wireless, emulator]))).toBe("3 phones");
    expect(adbLines(status([wireless, emulator]))).toEqual(["Pixel 7 · Wireless", "sdk_gphone64_x86_64 · Emulator"]);
  });

  it("adds adb's word for a state that isn't device", () => {
    const unauthorized: AdbDevice = { ...usb, state: "unauthorized", model: null };
    expect(adbLabel(status([unauthorized]))).toBe("Phone · USB · unauthorized");
    expect(adbLines(status([unauthorized]))).toEqual(["R5CT1234ABC · USB · unauthorized"]);
    expect(adbLabel(status([{ ...emulator, state: "offline" }]))).toBe("Emulator · offline");
    expect(adbLines(status([{ ...wireless, state: "offline" }]))).toEqual(["Pixel 7 · Wireless · offline"]);
  });

  it("keeps 2 phones when one of them isn't ready, and its line carries the word", () => {
    const offline: AdbDevice = { ...wireless, state: "offline" };
    expect(adbLabel(status([usb, offline]))).toBe("2 phones");
    expect(adbLines(status([usb, offline]))).toEqual(["Pixel 7 · USB", "Pixel 7 · Wireless · offline"]);
  });

  it("says adb not answering while the server doesn't, with the reason in the tooltip", () => {
    const silent = status([], "connect ECONNREFUSED 127.0.0.1:5037");
    expect(adbLabel(silent)).toBe("adb not answering");
    expect(adbLines(silent)).toEqual(["adb's server doesn't answer: connect ECONNREFUSED 127.0.0.1:5037"]);
  });

  it("answers no item without a watcher", () => {
    expect(NO_ADB).toEqual({ found: false, settled: true, devices: [], error: null });
  });
});
