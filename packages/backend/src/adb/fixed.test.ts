// The fixed-adb.json seam (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The test seam).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent } from "@hive/shared";
import { removeTemp } from "../testing";
import { startFakeAdb, type FakeAdb } from "./fakeAdb";
import { FIXED_ADB_FILE, FixedAdb, parseFixedAdb } from "./fixed";
import { AdbWatcher, adbFrame } from "./watcher";

const PATH = "C:\\data\\fixed-adb.json";

describe("parseFixedAdb", () => {
  it("turns the lines into devices, found by default and always settled", () => {
    const text = JSON.stringify({ lines: ["R5CT1234ABC device product:o1s model:SM_G991B transport_id:1", "emulator-5554 device"] });
    expect(parseFixedAdb(PATH, text)).toEqual({
      found: true,
      settled: true,
      devices: [
        { serial: "R5CT1234ABC", state: "device", transport: "usb", model: "SM G991B" },
        { serial: "emulator-5554", state: "device", transport: "emulator", model: null },
      ],
      error: null,
    });
    expect(parseFixedAdb(PATH, "{}")).toEqual({ found: true, settled: true, devices: [], error: null });
  });

  it("reads found false and an error string", () => {
    expect(parseFixedAdb(PATH, '{ "found": false }')).toEqual({ found: false, settled: true, devices: [], error: null });
    expect(parseFixedAdb(PATH, '{ "error": "connect ECONNREFUSED 127.0.0.1:5037" }')).toEqual({
      found: true, settled: true, devices: [], error: "connect ECONNREFUSED 127.0.0.1:5037",
    });
  });

  it("names the file in the error of a file that doesn't parse or has the wrong shape", () => {
    for (const text of ["{ not json", "[]", '{ "found": "yes" }', '{ "lines": "one" }', '{ "lines": [1] }', '{ "error": 5 }', null]) {
      const status = parseFixedAdb(PATH, text);
      expect(status, String(text)).toMatchObject({ found: true, settled: true, devices: [] });
      expect(status.error, String(text)).toMatch(/^Couldn't read C:\\data\\fixed-adb\.json: /);
    }
  });
});

describe("the fixed file", () => {
  let dir: string;
  let fake: FakeAdb | null = null;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-adb-fixed-"));
  });
  afterEach(async () => {
    await fake?.close();
    fake = null;
    removeTemp(dir);
  });

  it("sees a change to the file within the poll", async () => {
    const path = join(dir, FIXED_ADB_FILE);
    writeFileSync(path, JSON.stringify({ lines: [] }));
    const fixed = new FixedAdb(path, 20);
    const changes: number[] = [];
    fixed.start((status) => changes.push(status.devices.length));
    try {
      expect(fixed.current().devices).toEqual([]);
      writeFileSync(path, JSON.stringify({ lines: ["emulator-5554 device"] }));
      await vi.waitFor(() => expect(changes).toEqual([1]));
      expect(fixed.current().devices[0]!.transport).toBe("emulator");
    } finally {
      fixed.stop();
    }
  });

  it("makes the watcher never connect and never start a server, and emit on each change of the file", async () => {
    fake = await startFakeAdb((s) => s.write("OKAY" + adbFrame("")));
    const path = join(dir, FIXED_ADB_FILE);
    writeFileSync(path, JSON.stringify({ lines: ["R5CT1234ABC unauthorized transport_id:1"] }));
    const events: HiveEvent[] = [];
    const startServer = vi.fn(async () => {});
    const watcher = new AdbWatcher({
      hub: { emit: (e) => events.push(e) }, dataDir: dir, platform: "win32", env: {}, port: fake.port,
      adbPath: "C:\\adb.exe", startServer, retryMs: 20, fixedPollMs: 20,
    });
    watcher.start();
    try {
      expect(watcher.status()).toEqual({
        found: true, settled: true, devices: [{ serial: "R5CT1234ABC", state: "unauthorized", transport: "usb", model: null }], error: null,
      });
      expect(events).toHaveLength(1);
      writeFileSync(path, JSON.stringify({ error: "it closed the connection" }));
      await vi.waitFor(() => expect(watcher.status().error).toBe("it closed the connection"));
      expect(events).toHaveLength(2);
      writeFileSync(path, JSON.stringify({ found: false }));
      await vi.waitFor(() => expect(watcher.status().found).toBe(false));
      expect(events).toHaveLength(3);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(fake.sockets).toHaveLength(0);
      expect(startServer).not.toHaveBeenCalled();
    } finally {
      watcher.stop();
    }
  });
});
