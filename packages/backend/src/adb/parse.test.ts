import { describe, expect, it } from "vitest";
import { parseDeviceLines, transportOf } from "./parse";

describe("adb's device lines", () => {
  it("reads a Windows -l line, which has no usb: field, as USB with its model", () => {
    expect(parseDeviceLines("R5CT1234ABC\tdevice product:o1s model:SM_G991B device:o1s transport_id:1\n")).toEqual([
      { serial: "R5CT1234ABC", state: "device", transport: "usb", model: "SM G991B" },
    ]);
  });

  it("turns model:Pixel_7 into Pixel 7, and gives an unauthorized line a null model", () => {
    const text = [
      "2A221FDH2000Q4          device usb:1-1 product:panther model:Pixel_7 device:panther transport_id:3",
      "R5CT1234ABC             unauthorized usb:1-2 transport_id:4",
    ].join("\n");
    expect(parseDeviceLines(text)).toEqual([
      { serial: "2A221FDH2000Q4", state: "device", transport: "usb", model: "Pixel 7" },
      { serial: "R5CT1234ABC", state: "unauthorized", transport: "usb", model: null },
    ]);
  });

  it("tells an emulator and a wireless device from the serial", () => {
    expect(transportOf("emulator-5554")).toBe("emulator");
    expect(transportOf("192.168.1.20:37099")).toBe("wireless");
    expect(transportOf("adb-2A221FDH2000Q4-AbCdEf._adb-tls-connect._tcp")).toBe("wireless");
    expect(transportOf("adb-2A221FDH2000Q4-AbCdEf._adb._tcp.")).toBe("wireless");
    expect(transportOf("2A221FDH2000Q4")).toBe("usb");
    const text = "emulator-5554 device product:sdk_gphone64_x86_64 model:sdk_gphone64_x86_64 device:emu64xa transport_id:1\r\n" +
      "192.168.1.20:37099 offline transport_id:2\r\n";
    expect(parseDeviceLines(text)).toEqual([
      { serial: "emulator-5554", state: "device", transport: "emulator", model: "sdk gphone64 x86 64" },
      { serial: "192.168.1.20:37099", state: "offline", transport: "wireless", model: null },
    ]);
  });

  it("gives no device for empty text and blank lines", () => {
    expect(parseDeviceLines("")).toEqual([]);
    expect(parseDeviceLines("\n  \r\n")).toEqual([]);
  });
});
