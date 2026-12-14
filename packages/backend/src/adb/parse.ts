// adb's device list, one line per device, as `host:track-devices-l` sends it
// (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The watcher).
import type { AdbDevice, AdbTransport } from "@hive/shared";

/**
 * The transport from the serial. adb's `usb:` field can't decide it: adb on Windows leaves it out of the `-l` lines.
 * `emulator-…` is an emulator; `host:port`, or an mDNS name of Wireless debugging, is wireless; anything else is USB.
 */
export function transportOf(serial: string): AdbTransport {
  if (serial.startsWith("emulator-")) return "emulator";
  if (serial.includes("._adb-tls-connect._tcp") || serial.includes("._adb._tcp")) return "wireless";
  if (/:\d+$/.test(serial)) return "wireless";
  return "usb";
}

/**
 * Each non-empty line: the serial, the state, then `key:value` fields. `model:Pixel_7` is the model "Pixel 7"; a line
 * with no model, as an `unauthorized` device's, has a null one.
 */
export function parseDeviceLines(text: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [serial, state, ...fields] = line.trim().split(/\s+/);
    if (!serial || !state) continue;
    let model: string | null = null;
    for (const field of fields) {
      if (!field.startsWith("model:")) continue;
      const value = field.slice("model:".length).replace(/_/g, " ").trim();
      model = value === "" ? null : value;
    }
    devices.push({ serial, state, transport: transportOf(serial), model });
  }
  return devices;
}
