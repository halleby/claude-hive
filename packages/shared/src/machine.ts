// The computer the hive runs on: its CPU, its memory and the phone on adb, for ☰ and the Computer page
// (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md).

import type { AdbNamed, PhoneLink } from "./adb";

/** One look at the whole computer. A figure is a whole percent in use, or null when it couldn't be read. */
export interface MachineSample {
  /** Milliseconds since the epoch. */
  at: number;
  cpu: number | null;
  memory: number | null;
}

/** GET /api/machine. */
export interface MachineStatus {
  /** The newest sample; null until the first one, a few seconds after the hive starts. */
  now: MachineSample | null;
  memoryBytes: number;
  /** The phone on adb in words, such as "Phone · USB"; null when the computer has no adb. Never a serial. */
  phone: string | null;
  /** The connections a phone is ready on, for the icons; empty while none is. */
  phoneLinks: PhoneLink[];
  /** Every device on adb by name, with no serial; left out while adb lists none. */
  devices?: AdbNamed[];
}

/** GET /api/machine/history: the last hour, oldest first. */
export interface MachineHistory {
  /** When the log began, which is when the hive started. */
  since: number;
  samples: MachineSample[];
}

export const MACHINE_SAMPLE_MS = 5000;
export const MACHINE_KEPT_MS = 60 * 60_000;
