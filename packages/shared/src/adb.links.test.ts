import { describe, expect, it } from "vitest";
import { phoneLinks, type AdbDevice, type AdbStatus } from "./adb";

const device = (transport: AdbDevice["transport"], state = "device"): AdbDevice => ({ serial: transport, state, transport, model: null });
const status = (devices: AdbDevice[], over: Partial<AdbStatus> = {}): AdbStatus => ({ found: true, settled: true, devices, error: null, ...over });

describe("phoneLinks", () => {
  it("names each connection a phone is ready on once, Wi-Fi first", () => {
    expect(phoneLinks(status([device("usb")]))).toEqual(["usb"]);
    expect(phoneLinks(status([device("usb"), device("wireless"), device("usb")]))).toEqual(["wireless", "usb"]);
  });

  it("is empty for a phone adb can't use, an emulator alone, and no answer from adb", () => {
    expect(phoneLinks(status([]))).toEqual([]);
    expect(phoneLinks(status([device("usb", "unauthorized"), device("wireless", "offline"), device("emulator")]))).toEqual([]);
    for (const over of [{ found: false }, { settled: false }, { error: "refused" }]) expect(phoneLinks(status([device("usb")], over))).toEqual([]);
  });
});
