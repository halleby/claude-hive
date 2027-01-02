// The computer's CPU and memory log, and its routes (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md).
import { afterEach, describe, expect, it } from "vitest";
import { MACHINE_KEPT_MS, MACHINE_SAMPLE_MS, type AdbStatus } from "@hive/shared";
import { startHarness, type Harness } from "../remote/harness";
import { MachineLog, type MachineDeps } from ".";

const GB = 2 ** 30;

/** A computer whose clock, CPU times and free memory the test sets. */
function computer(platform: NodeJS.Platform = "win32") {
  const state = { now: 1_000_000, busy: 0, idle: 0, free: 8 * GB };
  const deps: MachineDeps = {
    cpus: () => [{ times: { user: state.busy, nice: 0, sys: 0, irq: 0, idle: state.idle } }],
    totalmem: () => 32 * GB, freemem: () => state.free, platform, now: () => state.now,
  };
  const log = new MachineLog(deps);
  const step = (busy: number, idle: number, ms = MACHINE_SAMPLE_MS) => {
    state.now += ms;
    state.busy += busy;
    state.idle += idle;
    log.sample();
  };
  return { log, state, step };
}

describe("MachineLog", () => {
  it("has the CPU's share since the sample before, and the memory in use", () => {
    const { log, state, step } = computer();
    expect(log.now()).toBeNull();
    step(25, 75);
    state.free = 16 * GB;
    step(90, 10);
    expect(log.history().samples).toEqual([
      { at: 1_005_000, cpu: 25, memory: 75 }, { at: 1_010_000, cpu: 90, memory: 50 },
    ]);
    expect(log.now()).toEqual({ at: 1_010_000, cpu: 90, memory: 50 });
  });

  it("keeps the last hour only, also after the computer slept", () => {
    const { log, state, step } = computer();
    for (let i = 0; i < 800; i++) step(1, 1);
    const kept = log.history().samples;
    expect(kept).toHaveLength(MACHINE_KEPT_MS / MACHINE_SAMPLE_MS);
    expect(kept[0]!.at).toBeGreaterThan(state.now - MACHINE_KEPT_MS);
    step(1, 1, 2 * MACHINE_KEPT_MS);
    expect(log.history().samples).toHaveLength(1);
  });

  it("drops samples from after a clock that was set back", () => {
    const { log, step } = computer();
    step(1, 1);
    step(1, 1, -60_000);
    expect(log.history().samples).toHaveLength(1);
  });

  it("gives no CPU figure when no time passed, and no memory figure on macOS", () => {
    const { log, step } = computer("darwin");
    step(0, 0);
    expect(log.now()).toMatchObject({ cpu: null, memory: null });
  });
});

describe("/api/machine", () => {
  let h: Harness | null = null;
  afterEach(async () => {
    await h?.close();
    h = null;
  });
  const STATUS: AdbStatus = {
    found: true, settled: true, error: null,
    devices: [{ serial: "R5CT1234ABC", state: "device", transport: "wireless", model: "SM G991B" }],
  };

  it("answers a paired phone with the figures and the phone by name, never its serial", async () => {
    const { log, step } = computer();
    step(25, 75);
    h = await startHarness({ remoteOn: true, machine: log, adb: { status: () => STATUS } });
    const { cookie } = await h.pairPhone();
    const now = await h.phone("GET", "/api/machine", { cookie });
    expect(now).toMatchObject({
      status: 200, body: { now: { cpu: 25, memory: 75 }, memoryBytes: 32 * GB, phone: "Phone · Wireless", devices: [{ words: "SM G991B · Wireless", links: ["wireless"] }] },
    });
    expect(now.text).not.toMatch(/R5CT1234ABC/);
    expect((await h.phone("GET", "/api/machine/history", { cookie })).body.samples).toHaveLength(1);
    for (const path of ["/api/machine", "/api/machine/history"]) {
      expect((await h.phone("GET", path)).status, `${path} unpaired`).not.toBe(200);
    }
  });

  it("names no phone on a computer without adb, or before adb has answered", async () => {
    let status: AdbStatus = { ...STATUS, found: false };
    h = await startHarness({ machine: computer().log, adb: { status: () => status } });
    expect((await h.local("GET", "/api/machine")).body).toMatchObject({ now: null, phone: null });
    status = { ...STATUS, settled: false };
    expect((await h.local("GET", "/api/machine")).body.phone).toBeNull();
  });
});
