// The phone on adb, in the desktop header (docs/specs/2026-12-14-phone-connection-status-in-the-header.md).
// GET /api/adb's answer, and the words the header's adb item draws. The page makes no words of its own.

/** How adb reaches a device, from its serial: `emulator-…`, `host:port` or an mDNS name, else USB. */
export type AdbTransport = "usb" | "wireless" | "emulator";

/** One line of adb's device list. */
export interface AdbDevice {
  serial: string;
  /** adb's own word: `device` when ready, else `unauthorized`, `offline`, `authorizing` and the rest. */
  state: string;
  transport: AdbTransport;
  /** `model:Pixel_7` as "Pixel 7"; null when adb gives none, as for an `unauthorized` device. */
  model: string | null;
}

/** GET /api/adb. */
export interface AdbStatus {
  /** False when no adb is found and no server answers on the port: the page draws no item. */
  found: boolean;
  /** False until the watcher's first try settles: the page draws nothing meanwhile. It stays true. */
  settled: boolean;
  devices: AdbDevice[];
  /** Why adb's server doesn't answer; null while it does. */
  error: string | null;
}

/** The status without a watcher, as in `createApp` tests: no item. */
export const NO_ADB: AdbStatus = { found: false, settled: true, devices: [], error: null };

const SEP = " · ";

const TRANSPORT_WORDS: Record<AdbTransport, string> = { usb: "USB", wireless: "Wireless", emulator: "Emulator" };

/** How a phone is connected: an emulator is no phone. */
export type PhoneLink = Exclude<AdbTransport, "emulator">;

/**
 * The connections phones are ready on, each once, Wi-Fi first: the icons beside the phone's in the header and ☰
 * (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). Empty with no phone, one that adb can't use
 * (`unauthorized`, `offline`), an emulator alone, or no answer from adb: then nothing is drawn.
 */
export function phoneLinks(status: AdbStatus): PhoneLink[] {
  if (!status.found || !status.settled || status.error !== null) return [];
  return (["wireless", "usb"] as const).filter((link) => status.devices.some((d) => d.state === "device" && d.transport === link));
}

/** The item's words: "No phone", "Phone · USB", "Emulator", "2 phones", "adb not answering". */
export function adbLabel(status: AdbStatus): string {
  if (status.error !== null) return "adb not answering";
  const { devices } = status;
  const device = devices[0];
  if (device === undefined) return "No phone";
  if (devices.length > 1) return `${devices.length} phones`;
  const base = device.transport === "emulator" ? "Emulator" : `Phone${SEP}${TRANSPORT_WORDS[device.transport]}`;
  return device.state === "device" ? base : `${base}${SEP}${device.state}`;
}

/** A device on adb as a paired phone may see it: its line of words, and the connection it is ready on. Never a serial. */
export interface AdbNamed {
  words: string;
  links: PhoneLink[];
}

/**
 * Every device by name, for a paired phone (docs/changelog/2027-01-02-device-names-on-a-paired-phone.md): "Pixel 7 ·
 * Wireless". One that gives no name reads "Phone · USB · unauthorized", since its serial never leaves the desktop.
 */
export function adbNamed(status: AdbStatus): AdbNamed[] {
  if (!status.found || !status.settled || status.error !== null) return [];
  return status.devices.map((device) => {
    const alone = { ...status, devices: [device] };
    return { words: device.model === null ? adbLabel(alone) : adbLines(alone)[0]!, links: phoneLinks(alone) };
  });
}

/** The tooltip, one line per device: "Pixel 7 · Wireless · offline". */
export function adbLines(status: AdbStatus): string[] {
  if (status.error !== null) return [`adb's server doesn't answer: ${status.error}`];
  if (status.devices.length === 0) return ["adb lists no device."];
  return status.devices.map((d) => {
    const parts = [d.model ?? d.serial, TRANSPORT_WORDS[d.transport]];
    if (d.state !== "device") parts.push(d.state);
    return parts.join(SEP);
  });
}
