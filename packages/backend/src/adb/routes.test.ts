// GET /api/adb (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The route and the event): the watcher's
// status on loopback, no item without a watcher, and the 403 every Meshnet request gets, paired phone or not.
import { afterEach, describe, expect, it } from "vitest";
import { NO_ADB, type AdbStatus } from "@hive/shared";
import { startHarness, type Harness } from "../remote/harness";
import { ADB_DESKTOP_ONLY } from "../routes/adb";

const STATUS: AdbStatus = {
  found: true,
  settled: true,
  devices: [{ serial: "R5CT1234ABC", state: "device", transport: "usb", model: "SM G991B" }],
  error: null,
};

describe("/api/adb", () => {
  let h: Harness | null = null;
  afterEach(async () => {
    await h?.close();
    h = null;
  });

  it("answers the watcher's status on loopback", async () => {
    h = await startHarness({ adb: { status: () => STATUS } });
    expect(await h.local("GET", "/api/adb")).toMatchObject({ status: 200, body: STATUS });
  });

  it("answers no item without a watcher", async () => {
    h = await startHarness();
    expect(await h.local("GET", "/api/adb")).toMatchObject({ status: 200, body: NO_ADB });
    expect(NO_ADB).toEqual({ found: false, settled: true, devices: [], error: null });
  });

  it("is a 403 over Meshnet for a paired phone and an unpaired one, in every spelling", async () => {
    h = await startHarness({ remoteOn: true, adb: { status: () => STATUS } });
    const { cookie } = await h.pairPhone();
    for (const target of ["/api/adb", "/API/Adb", "/api//adb", "/api/%61db", "/api/adb/"]) {
      const paired = await h.phone("GET", target, { cookie });
      expect(paired.status, target).toBe(403);
      expect(paired.body, target).toEqual({ error: ADB_DESKTOP_ONLY });
      expect(JSON.stringify(paired.body), target).not.toContain("R5CT1234ABC");
      expect((await h.phone("GET", target)).status, `${target} unpaired`).toBe(403);
    }
  });
});
