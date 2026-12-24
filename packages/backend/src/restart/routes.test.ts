// /api/restart* (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md): its shape on loopback, ?check=1,
// the 409 refusal, and who gets past the guard over Meshnet. phone.test.ts has what a paired phone gets.
import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RestartInfo } from "@hive/shared";
import { createApp } from "../app";
import { ProjectChats } from "../chats";
import { HiveDb } from "../db";
import { EventHub } from "../events";
import * as gitService from "../git";
import { Hive } from "../hive";
import { Notifier, Presence } from "../notifications";
import { startHarness, type Harness } from "../remote/harness";
import { allowedWhileRestarting } from "../routes/api";
import { FakeProbe, FakeRunner, FakeSender, FakeSounds, FakeUsageSource, removeTemp } from "../testing";
import { UsageService } from "../usage";
import { RESTARTING_NOW, RestartController, type RestartGit } from "./controller";
import { RestartGate } from "./gate";

const RUNNING = "1".repeat(40);
const NEXT = "2".repeat(40);

describe("/api/restart on loopback", () => {
  let server: Server;
  let port: number;
  let db: HiveDb;
  let dir: string;
  let fetches: number;
  let gate: RestartGate;
  let refusal: string | null;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "hive-restart-routes-"));
    db = new HiveDb(":memory:");
    const hub = new EventHub();
    const runner = new FakeRunner();
    const role = (name: string) => ({ name, model: "opus", kind: "conversation", instructions: "" });
    gate = new RestartGate();
    const chats = new ProjectChats({ db, hub, runner, role, gate });
    const hive = new Hive({ db, hub, git: gitService, runner, probe: new FakeProbe(), role, specFormatDir: "/nonexistent", chats, gate });
    fetches = 0;
    refusal = null;
    const git: RestartGit = {
      commitOf: async (_root, ref) => (ref === "HEAD" ? RUNNING : NEXT),
      hasOrigin: async () => true,
      currentBranch: async () => "main",
      fetchMain: async () => (fetches++, { ok: true }),
      commitsBetween: async (_r, from, to) =>
        from === to ? { commits: [], count: 0 } : { commits: [{ sha: NEXT, subject: "Next", at: "2026-12-02T10:00:00Z" }], count: 1 },
      refusal: async () => refusal,
      fastForward: async () => ({ ok: true, moved: true }),
      resetKeep: async () => ({ ok: true }),
      lockChanged: async () => false,
      readStamp: () => null,
      showFile: async () => "",
    };
    const restart = new RestartController({
      hive, chats, gate, hub, db, checkout: dir, runningCommit: RUNNING, version: "v0.1.0", dbPath: join(dir, "hive.db"),
      port: 0, lifecycle: "start", git, log: () => {},
    });
    const presence = new Presence();
    const notifier = new Notifier({
      hive, chats, db, hub, sender: new FakeSender(), sounds: new FakeSounds(), presence, ports: [5173], hivePort: 4317, log: () => {},
    });
    const usage = new UsageService({ source: new FakeUsageSource(), hub });
    // The guard needs the real port, which is only known once listening: listen once to learn a free one.
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [0], chats, usage, notifier, presence }).listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
    server.close();
    server = await new Promise<Server>((resolve) => {
      const s = createApp(hive, hub, { ports: [port], chats, usage, notifier, presence, restart }).listen(port, "127.0.0.1", () => resolve(s));
    });
  });
  afterEach(() => {
    server.close();
    db.close();
    removeTemp(dir);
  });

  const call = async (method: string, path: string) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method });
    return { status: res.status, body: (await res.json()) as any };
  };

  it("answers GET with the RestartInfo shape, and ?check=1 fetches first", async () => {
    const { status, body } = await call("GET", "/api/restart");
    expect(status).toBe(200);
    const info = body as RestartInfo;
    expect(Object.keys(info).sort()).toEqual([
      "failure", "held", "landing", "lastRestart", "lockChanged", "nowPressed", "offReason", "on", "origin", "phase",
      "plainRestart", "refusal", "restartNow", "running", "runningNow", "steps",
    ]);
    expect(info).toMatchObject({ on: true, phase: "idle", running: { commit: RUNNING, version: "v0.1.0" }, steps: expect.any(Array) });
    expect(fetches).toBe(0);
    const checked = await call("GET", "/api/restart?check=1");
    expect(fetches).toBe(1);
    expect((checked.body as RestartInfo).origin).toMatchObject({ commit: NEXT, count: 1 });
  });

  it("answers the press with 409 and the refusal, and Restart now with nothing under way with 409", async () => {
    refusal = "Can't update: app.txt is changed in the hive's checkout.";
    expect(await call("POST", "/api/restart")).toEqual({ status: 409, body: { error: refusal } });
    expect((await call("POST", "/api/restart/now")).status).toBe(409);
  });

  it("refuses new work while the hand-over runs, and still answers the stream, health, reads and the restart's routes", async () => {
    gate.close();
    const post = async (path: string, body: unknown) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as any };
    };
    expect(await post("/api/cards", { projectId: "p", title: "New", text: "An idea." })).toEqual({
      status: 409, body: { error: RESTARTING_NOW },
    });
    expect((await post("/api/cards/c1/move", { lane: "refine" })).status).toBe(409);
    expect((await call("DELETE", "/api/cards/c1")).status).toBe(409);
    expect((await call("GET", "/api/cards/c1/ship")).body).toEqual({ error: RESTARTING_NOW });
    expect((await call("GET", "/API/Projects/p/Removal/")).status).toBe(409);
    expect((await call("GET", "/api/board")).status).toBe(200);
    expect((await call("GET", "/api/health")).status).toBe(200);
    expect((await call("GET", "/api/restart")).status).toBe(200);
    expect((await call("DELETE", "/api/restart")).status).toBe(200);
    expect((await post("/api/presence", { tab: "t1", inFront: true })).status).not.toBe(409);
    gate.open();
    expect((await post("/api/cards/c1/move", { lane: "refine" })).status).not.toBe(409);
  });

  it("names what it still answers while restarting", () => {
    expect(allowedWhileRestarting("GET", "/events")).toBe(true);
    expect(allowedWhileRestarting("POST", "/restart/now")).toBe(true);
    expect(allowedWhileRestarting("GET", "/cards/x")).toBe(true);
    expect(allowedWhileRestarting("GET", "/cards/x/ship")).toBe(false);
    expect(allowedWhileRestarting("PUT", "/projects/p/rulebook")).toBe(false);
    expect(allowedWhileRestarting("POST", "/cards/x/land")).toBe(false);
    expect(allowedWhileRestarting("PATCH", "/settings")).toBe(false);
  });

  it("closes Home's line with DELETE /api/restart/last, and a failure with DELETE /api/restart", async () => {
    db.setSetting("lastRestart", { kind: "updated" });
    expect((await call("GET", "/api/restart")).body.lastRestart).toEqual({ kind: "updated" });
    expect((await call("DELETE", "/api/restart/last")).body.lastRestart).toBeNull();
    expect((await call("DELETE", "/api/restart")).body).toMatchObject({ phase: "idle", failure: null });
  });
});

describe("/api/restart over Meshnet", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await startHarness({ remoteOn: true });
  });
  afterEach(async () => {
    await h.close();
  });

  it("is a 401 for an unpaired phone, in every spelling and with every method, and lets a paired one through", async () => {
    const { cookie } = await h.pairPhone();
    const targets = [
      "/api/restart", "/api/restart?check=1", "/api/restart/now", "/api/restart/last", "/API/Restart", "/api//restart",
      "/api/%72estart", "/api/restart/", "/api/restart%2Fnow",
    ];
    for (const target of targets) {
      for (const method of ["GET", "POST", "DELETE"]) {
        const unpaired = await h.phone(method, target);
        expect(unpaired.status, `${method} ${target} unpaired`).toBe(401);
        expect(unpaired.body, `${method} ${target} unpaired`).toMatchObject({ paired: false });
        // This harness has no restart, so a paired phone's request gets past the guard and finds no route.
        expect((await h.phone(method, target, { cookie })).status, `${method} ${target}`).toBe(404);
      }
    }
  });
});
