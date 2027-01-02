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

/** adb's own words for a state; "no" begins "no permissions". */
const STATES = new Set([
  "device", "offline", "unauthorized", "authorizing", "connecting", "bootloader", "recovery", "rescue", "sideload", "host",
  "detached", "unknown", "no",
]);

/**
 * Each non-empty line: the serial, the state, then `key:value` fields. `model:Pixel_7` is the model "Pixel 7"; a line
 * with no model, as an `unauthorized` device's, has a null one. A serial may hold a space, as an mDNS name ending in
 * " (2)._adb-tls-connect._tcp" does, so the state is the first of adb's words after it: a piece of the serial read as
 * the state would reach a paired phone.
 */
export function parseDeviceLines(text: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  for (const line of text.split(/\r?\n/)) {
    const words = line.trim().split(/\s+/);
    const known = words.findIndex((word, i) => i > 0 && STATES.has(word));
    const at = known === -1 ? 1 : known;
    const serial = words.slice(0, at).join(" ");
    const state = words[at];
    if (!serial || !state) continue;
    const fields = words.slice(at + 1);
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
