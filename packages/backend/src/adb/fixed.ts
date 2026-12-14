// A fixed adb file for checking (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The test seam): a
// `fixed-adb.json` beside the database stands in for adb's server, so a card's test hive can show any device list
// without a phone. Modelled on `usage/fixed.ts`.
import { existsSync, readFileSync } from "node:fs";
import type { AdbStatus } from "@hive/shared";
import { parseDeviceLines } from "./parse";

export const FIXED_ADB_FILE = "fixed-adb.json";
/** The file is looked at every 2 s. */
export const FIXED_ADB_POLL_MS = 2000;

function failed(path: string, reason: string): AdbStatus {
  return { found: true, settled: true, devices: [], error: `Couldn't read ${path}: ${reason}` };
}

/**
 * `{ found?: boolean = true, lines?: string[], error?: string | null = null }`, with the lines through adb's own parser.
 * Always settled. A file that doesn't parse, or has the wrong shape, is found with no devices and an error naming it.
 */
export function parseFixedAdb(path: string, text: string | null): AdbStatus {
  if (text === null) return failed(path, "the file isn't there");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return failed(path, err instanceof Error ? err.message : String(err));
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return failed(path, "it isn't a JSON object");
  const o = raw as Record<string, unknown>;
  if (o.found !== undefined && typeof o.found !== "boolean") return failed(path, "found isn't true or false");
  if (o.lines !== undefined && !(Array.isArray(o.lines) && o.lines.every((l) => typeof l === "string"))) {
    return failed(path, "lines isn't a list of strings");
  }
  if (o.error !== undefined && o.error !== null && typeof o.error !== "string") return failed(path, "error isn't a string or null");
  const lines = (o.lines as string[] | undefined) ?? [];
  return {
    found: (o.found as boolean | undefined) ?? true,
    settled: true,
    devices: parseDeviceLines(lines.join("\n")),
    error: (o.error as string | null | undefined) ?? null,
  };
}

function readText(path: string): string | null {
  if (!existsSync(path)) return null;
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** Watches the file by polling its text; a change calls back with the new status. */
export class FixedAdb {
  private text: string | null;
  private status: AdbStatus;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly path: string,
    private readonly pollMs = FIXED_ADB_POLL_MS,
  ) {
    this.text = readText(path);
    this.status = parseFixedAdb(path, this.text);
  }

  current(): AdbStatus {
    return this.status;
  }

  start(onChange: (status: AdbStatus) => void): void {
    this.stop();
    this.timer = setInterval(() => {
      const text = readText(this.path);
      if (text === this.text) return;
      this.text = text;
      this.status = parseFixedAdb(this.path, text);
      onChange(this.status);
    }, this.pollMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
