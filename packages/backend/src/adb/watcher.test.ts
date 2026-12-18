// The watcher against a fake adb server on a free port (docs/specs/2026-12-14-phone-connection-status-in-the-header.md,
// The watcher). No test opens port 5037 or runs a real adb.
import { mkdtempSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdbStatus, HiveEvent } from "@hive/shared";
import { removeTemp } from "../testing";
import { freePort, startFakeAdb, type FakeAdb } from "./fakeAdb";
import { AdbWatcher, adbFrame, type AdbWatcherOptions } from "./watcher";

const USB = "R5CT1234ABC\tdevice product:o1s model:SM_G991B device:o1s transport_id:1\n";
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("AdbWatcher", () => {
  let dir: string;
  let fake: FakeAdb | null;
  let watcher: AdbWatcher | null;
  /** The status at each adb.updated. */
  let seen: AdbStatus[];
  let events: HiveEvent[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "hive-adb-"));
    fake = null;
    watcher = null;
    seen = [];
    events = [];
  });
  afterEach(async () => {
    watcher?.stop();
    await fake?.close();
    removeTemp(dir);
  });

  const watch = (options: Partial<AdbWatcherOptions>) => {
    const w: AdbWatcher = new AdbWatcher({
      hub: {
        emit: (event) => {
          events.push(event);
          seen.push(w.status());
        },
      },
      dataDir: dir,
      platform: "win32",
      env: {},
      adbPath: null,
      startServer: vi.fn(async () => {}),
      retryMs: 20,
      ...options,
    });
    watcher = w;
    w.start();
    return w;
  };

  it("asks for the device list and settles with no device on OKAY then 0000, emitting once", async () => {
    fake = await startFakeAdb((s) => s.write("OKAY" + adbFrame("")));
    const w = watch({ port: fake.port });
    await vi.waitFor(() => expect(w.status().settled).toBe(true));
    expect(fake.requests).toEqual(["0014host:track-devices-l"]);
    expect(w.status()).toEqual({ found: true, settled: true, devices: [], error: null });
    expect(events).toEqual([{ type: "adb.updated" }]);
  });

  it("follows a plug-in and an unplug, parses a message split over two chunks once, and skips a list it holds", async () => {
    let socket: Socket | null = null;
    fake = await startFakeAdb((s) => {
      socket = s;
      s.write("OKAY" + adbFrame(USB));
    });
    const w = watch({ port: fake.port });
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(w.status().devices).toEqual([{ serial: "R5CT1234ABC", state: "device", transport: "usb", model: "SM G991B" }]);

    socket!.write(adbFrame(""));
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(w.status().devices).toEqual([]);

    const message = adbFrame(USB);
    socket!.write(message.slice(0, 3));
    await delay(50);
    socket!.write(message.slice(3));
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(w.status().devices).toHaveLength(1);

    socket!.write(message);
    await delay(150);
    expect(seen).toHaveLength(3);
    expect(fake.sockets).toHaveLength(1);
  });

  it("emits once for each state on the way to device", async () => {
    fake = await startFakeAdb((s) => {
      s.write("OKAY");
      s.write(adbFrame("R5CT1234ABC\toffline transport_id:1\n"));
      s.write(adbFrame("R5CT1234ABC\tunauthorized transport_id:1\n"));
      s.write(adbFrame(USB));
    });
    const w = watch({ port: fake.port });
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(seen.map((s) => s.devices[0]?.state)).toEqual(["offline", "unauthorized", "device"]);
    expect(w.status().devices[0]).toMatchObject({ state: "device", model: "SM G991B" });
  });

  it("sets error on FAIL and its message, and the next answer clears it", async () => {
    fake = await startFakeAdb((s, n) => {
      if (n === 0) s.write("FAIL" + adbFrame("unknown host service"));
      else s.write("OKAY" + adbFrame(""));
    });
    watch({ port: fake.port });
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[0]).toEqual({ found: true, settled: true, devices: [], error: "it answered FAIL: unknown host service" });
    expect(seen[1]).toEqual({ found: true, settled: true, devices: [], error: null });
  });

  it("clears the devices on a closed connection, sets error, connects again after retryMs, and the answer clears error", async () => {
    fake = await startFakeAdb((s, n) => {
      s.write("OKAY" + adbFrame(USB));
      if (n === 0) setTimeout(() => s.end(), 30);
    });
    const w = watch({ port: fake.port });
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(seen[0]!.devices).toHaveLength(1);
    expect(seen[1]).toEqual({ found: true, settled: true, devices: [], error: "it closed the connection" });
    expect(seen[2]!.devices).toHaveLength(1);
    expect(seen[2]!.error).toBeNull();
    expect(fake.sockets).toHaveLength(2);
    expect(w.status().error).toBeNull();
  });

  it("counts a server that doesn't answer within answerMs as a failure", async () => {
    fake = await startFakeAdb(() => {});
    const w = watch({ port: fake.port, answerMs: 50, retryMs: 60_000 });
    await vi.waitFor(() => expect(w.status().settled).toBe(true));
    expect(w.status()).toEqual({ found: true, settled: true, devices: [], error: "it didn't answer within 0.05 s" });
  });

  it("starts the server once on a refused port, and the failed try after the start settles", async () => {
    const port = await freePort();
    const settledAtStart: boolean[] = [];
    const startServer = vi.fn(async () => {
      settledAtStart.push(watcher!.status().settled);
    });
    const w = watch({ port, adbPath: "C:\\Android\\platform-tools\\adb.exe", startServer, startEveryMs: 60_000 });
    await vi.waitFor(() => expect(w.status().settled).toBe(true));
    expect(startServer).toHaveBeenCalledTimes(1);
    expect(startServer).toHaveBeenCalledWith("C:\\Android\\platform-tools\\adb.exe");
    expect(settledAtStart).toEqual([false]);
    expect(w.status()).toMatchObject({ found: true, settled: true, devices: [] });
    expect(w.status().error).toMatch(/ECONNREFUSED/);
    // More refusals within startEveryMs start nothing, and change nothing the page sees.
    await delay(300);
    expect(startServer).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(1);

    // A server that comes up later is followed.
    fake = await startFakeAdb((s) => s.write("OKAY" + adbFrame(USB)), port);
    await vi.waitFor(() => expect(w.status().devices).toHaveLength(1));
    expect(w.status().error).toBeNull();
  });

  it("starts the server again once startEveryMs has passed", async () => {
    const port = await freePort();
    const startServer = vi.fn(async () => {});
    watch({ port, adbPath: "C:\\adb.exe", startServer, startEveryMs: 100 });
    await vi.waitFor(() => expect(startServer.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("gives found false with no adb and a refused port, never starts a server, and follows a server that starts later", async () => {
    const port = await freePort();
    const startServer = vi.fn(async () => {});
    const w = watch({ port, adbPath: null, startServer });
    await vi.waitFor(() => expect(w.status().settled).toBe(true));
    expect(w.status()).toEqual({ found: false, settled: true, devices: [], error: null });
    await delay(150);
    expect(startServer).not.toHaveBeenCalled();
    fake = await startFakeAdb((s) => s.write("OKAY" + adbFrame("")), port);
    await vi.waitFor(() => expect(w.status().found).toBe(true));
    expect(w.status()).toEqual({ found: true, settled: true, devices: [], error: null });
  });

  it("connects again after nothing once stopped, also while a server start runs", async () => {
    fake = await startFakeAdb((s) => {
      s.write("OKAY" + adbFrame(""));
      setTimeout(() => s.end(), 10);
    });
    const w = watch({ port: fake.port });
    await vi.waitFor(() => expect(fake!.sockets.length).toBeGreaterThanOrEqual(2));
    w.stop();
    // A connect the watcher began before stop() can still reach the fake after it. The fake takes connections in the
    // order they came, so once it has this probe of the test's own, it has every connection the watcher made.
    const probe = connect(fake.port, "127.0.0.1");
    await new Promise((resolve) => probe.once("connect", resolve));
    await vi.waitFor(() => expect(fake!.sockets.some((s) => s.remotePort === probe.localPort)).toBe(true));
    probe.destroy();
    const count = fake.sockets.length;
    await delay(200);
    expect(fake.sockets).toHaveLength(count);
    await fake.close();

    // Stopped while `adb start-server` runs: the try after it never comes.
    const port = await freePort();
    let finish = () => {};
    const startServer = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const v = watch({ port, adbPath: "C:\\adb.exe", startServer });
    await vi.waitFor(() => expect(startServer).toHaveBeenCalledTimes(1));
    v.stop();
    fake = await startFakeAdb((s) => s.write("OKAY" + adbFrame("")), port);
    finish();
    await delay(200);
    expect(fake.sockets).toHaveLength(0);
    expect(v.status().settled).toBe(false);
  });
});
