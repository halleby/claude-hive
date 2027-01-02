// The devices a paired phone may see (docs/changelog/2027-01-02-device-names-on-a-paired-phone.md).
import { expect, it } from "vitest";
import { adbNamed, NO_ADB, type AdbDevice, type AdbStatus } from "./adb";

const SERIAL = "R5CT1234ABC";
const device = (over: Partial<AdbDevice> = {}): AdbDevice => ({ serial: SERIAL, state: "device", transport: "usb", model: "Pixel 7", ...over });
const status = (devices: AdbDevice[], over: Partial<AdbStatus> = {}): AdbStatus => ({ found: true, settled: true, error: null, devices, ...over });

it("names every device, with the connection it is ready on", () => {
  expect(adbNamed(status([device({ transport: "wireless" }), device({ state: "offline" }), device({ transport: "emulator", model: "sdk gphone64" })]))).toEqual([
    { words: "Pixel 7 · Wireless", links: ["wireless"] },
    { words: "Pixel 7 · USB · offline", links: [] },
    { words: "sdk gphone64 · Emulator", links: [] },
  ]);
});

it("never puts a serial where a device gives no name", () => {
  const named = adbNamed(status([
    device({ model: null }), device({ model: null, state: "unauthorized" }),
    device({ model: null, transport: "wireless", serial: `adb-${SERIAL}-x1y2z3._adb-tls-connect._tcp` }),
    device({ model: null, transport: "emulator", serial: "emulator-5554" }),
  ]));
  expect(named.map((one) => one.words)).toEqual(["Phone · USB", "Phone · USB · unauthorized", "Phone · Wireless", "Emulator"]);
  expect(JSON.stringify(named)).not.toMatch(/R5CT|5554/);
});

it("names none without adb, before it has answered, or while it doesn't answer", () => {
  expect(adbNamed(NO_ADB)).toEqual([]);
  expect(adbNamed(status([device()], { settled: false }))).toEqual([]);
  expect(adbNamed(status([device()], { error: "ECONNREFUSED" }))).toEqual([]);
});
