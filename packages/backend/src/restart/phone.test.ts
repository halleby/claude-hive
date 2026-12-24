// Restart and update from a paired phone (docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md): who gets
// past the guard, what the phone may press, and that none of the computer's paths reach it.
import { request as httpsRequest } from "node:https";
import { join } from "node:path";
import { checkServerIdentity } from "node:tls";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HiveEvent, LastRestart, RestartInfo } from "@hive/shared";
import { MESHNET_IP, startHarness, type Harness } from "../remote/harness";
import { RestartController, type RestartGit } from "./controller";
import { RestartGate } from "./gate";
import { CANT_READ_CHECKOUT } from "./git";
import { eventForPhone, refusalForPhone } from "./phoneView";

const RUNNING = "1".repeat(40);
const NEXT = "2".repeat(40);
const SECRET = "C:\\Users\\someone\\hive";
const EVERY_ROUTE = [
  ["GET", "/api/restart"], ["GET", "/api/restart?check=1"], ["POST", "/api/restart"], ["POST", "/api/restart/now"],
  ["DELETE", "/api/restart"], ["DELETE", "/api/restart/last"],
] as const;

describe("/api/restart from a phone", () => {
  let h: Harness;
  let restart: RestartController;
  let refusal: string | null;
  let fetchFails: string | null;
  let pressed: number;

  beforeEach(async () => {
    refusal = null;
    fetchFails = null;
    pressed = 0;
    const git: RestartGit = {
      commitOf: async (_root, ref) => (ref === "HEAD" ? RUNNING : NEXT),
      hasOrigin: async () => true,
      currentBranch: async () => "main",
      fetchMain: async () => (fetchFails ? { ok: false, reason: fetchFails } : { ok: true }),
      commitsBetween: async (_r, from, to) =>
        from === to ? { commits: [], count: 0 } : { commits: [{ sha: NEXT, subject: "Next", at: "2026-12-24T10:00:00Z" }], count: 1 },
      refusal: async () => (pressed++, refusal),
      fastForward: async () => ({ ok: true, moved: true }),
      resetKeep: async () => ({ ok: true }),
      lockChanged: async () => false,
      readStamp: () => null,
      showFile: async () => "",
    };
    h = await startHarness({
      remoteOn: true,
      restart: ({ hive, chats, hub, db, dir }) =>
        (restart = new RestartController({
          hive, chats, gate: new RestartGate(), hub, db, checkout: dir, runningCommit: RUNNING, version: "v0.1.0",
          dbPath: join(dir, "hive.db"), port: 0, lifecycle: "start", git, log: () => {}, exit: () => {},
          // A check that runs until it's stopped, so the phone can press Cancel.
          run: (_command, _cwd, _limit, signal) =>
            new Promise((done) => signal!.addEventListener("abort", () => done({ ok: false, output: [], reason: "it was stopped" }))),
        })),
    });
  });
  afterEach(async () => {
    restart.stop();
    await h.close();
  });

  it("gives an unpaired phone nothing, over https and plain http", async () => {
    const { cookie } = await h.pairPhone();
    for (const [method, path] of EVERY_ROUTE) {
      const unpaired = await h.phone(method, path);
      expect(unpaired.status, `${method} ${path}`).toBe(401);
      expect(unpaired.body, `${method} ${path}`).toMatchObject({ paired: false });
      expect((await h.phone(method, path, { cookie: "wrong" })).status, `${method} ${path} with a wrong cookie`).toBe(401);
      // A paired phone's cookie is no use over plain http.
      expect((await h.plain(method, path, { cookie })).status, `${method} ${path} over http`).toBe(403);
      expect((await h.phone(method, path, { cookie, headers: { Origin: "https://evil.example" } })).status).toBe(403);
    }
    expect(pressed).toBe(0);
    expect(restart.info().phase).toBe("idle");
  });

  it("lets a paired phone read, press and cancel", async () => {
    const { cookie } = await h.pairPhone();
    const read = await h.phone("GET", "/api/restart?check=1", { cookie });
    expect(read.status).toBe(200);
    expect(read.body as RestartInfo).toMatchObject({ on: true, phase: "idle", origin: { commit: NEXT, count: 1 } });

    const press = await h.phone("POST", "/api/restart", { cookie });
    expect(press.status).toBe(200);
    expect(press.body).toMatchObject({ phase: "checking" });
    expect((await h.phone("POST", "/api/restart", { cookie })).status).toBe(409);
    expect((await h.phone("POST", "/api/restart/now", { cookie })).body).toMatchObject({ nowPressed: true });
    expect((await h.phone("DELETE", "/api/restart", { cookie })).body).toMatchObject({ phase: "idle", failure: null });
  });

  it("still keeps remote access and adb from it", async () => {
    const { cookie } = await h.pairPhone();
    for (const path of ["/api/remote", "/api/adb"]) expect((await h.phone("GET", path, { cookie })).status).toBe(403);
  });

  it("says what failed without git's words, which the computer still gets", async () => {
    const { cookie } = await h.pairPhone();
    fetchFails = `fatal: '${SECRET}' does not appear to be a git repository`;
    await h.phone("POST", "/api/restart", { cookie });
    await expect.poll(() => restart.info().failure).not.toBeNull();
    const phone = await h.phone("GET", "/api/restart", { cookie });
    expect(phone.body.failure).toEqual({
      step: "fetch", message: "Fetching origin/main failed. The hive keeps running 1111111.", output: [],
    });
    expect(phone.text).not.toContain("someone");
    expect((await h.local("GET", "/api/restart")).body.failure.message).toContain(SECRET);
  });

  it("keeps a failed check for the computer when the phone's Cancel arrives after it", async () => {
    const { cookie } = await h.pairPhone();
    fetchFails = "Could not resolve host: github.com";
    await h.phone("POST", "/api/restart", { cookie });
    await expect.poll(() => restart.info().failure).not.toBeNull();
    const late = await h.phone("DELETE", "/api/restart", { cookie });
    expect(late.status).toBe(200);
    expect(late.body).toMatchObject({ phase: "idle", failure: { step: "fetch", output: [] } });
    expect((await h.local("GET", "/api/restart")).body.failure.output).toEqual([fetchFails]);
    expect((await h.local("DELETE", "/api/restart")).body.failure).toBeNull();
  });

  it("leaves a rollback's output and log on the computer", async () => {
    const { cookie } = await h.pairPhone();
    const last: LastRestart = {
      kind: "rolled-back", from: RUNNING, to: NEXT, version: "v0.1.0", newCommits: [], count: 1, resumed: 0, waitsForYou: 0,
      heldStarted: 0, failedStep: "start", down: false, output: [`Error at ${SECRET}\\x.ts`], log: `${SECRET}\\logs\\r.log`,
      at: "2026-12-24T10:00:00Z",
    };
    h.db.setSetting("lastRestart", last);
    const phone = await h.phone("GET", "/api/restart", { cookie });
    expect(phone.body.lastRestart).toEqual({ ...last, output: [], log: null });
    expect((await h.local("GET", "/api/restart")).body.lastRestart).toEqual(last);
  });

  it("streams the restarting event to it without the log and the commands", async () => {
    const { cookie } = await h.pairPhone();
    const text = await new Promise<string>((resolve, reject) => {
      const req = httpsRequest({
        host: "127.0.0.1", port: h.remotePort, path: "/api/events", method: "GET", setHost: false, agent: false,
        headers: { host: `${MESHNET_IP}:${h.remotePort}`, cookie: `${h.cookieName}=${cookie}` },
        ca: h.remote.ca().cert, checkServerIdentity: (_host, cert) => checkServerIdentity(MESHNET_IP, cert),
      }, (res) => {
        let got = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          if (!got) {
            h.hub.emit({
              type: "restart.updated",
              restarting: { toCommit: NEXT, count: 1, install: false, limitMs: 1000, logPath: `${SECRET}\\r.log`, commands: [`cd "${SECRET}"`] },
            });
          }
          got += chunk;
          if (got.includes("restart.updated")) {
            resolve(got);
            req.destroy();
          }
        });
      });
      req.on("error", reject);
      req.end();
    });
    expect(text).toContain(NEXT);
    expect(text).not.toContain("someone");
  });

  it("cuts git's words from a refused press", async () => {
    const { cookie } = await h.pairPhone();
    refusal = `${CANT_READ_CHECKOUT} fatal: not a git repository: ${SECRET}`;
    expect(await h.phone("POST", "/api/restart", { cookie })).toMatchObject({ status: 409, body: { error: CANT_READ_CHECKOUT } });
    expect((await h.phone("GET", "/api/restart", { cookie })).body.refusal).toBe(CANT_READ_CHECKOUT);
    expect((await h.local("POST", "/api/restart")).body.error).toBe(refusal);
  });
});

describe("the phone's view", () => {
  it("keeps a refusal that names a file in the repo", () => {
    const text = "Can't update: packages/x.ts is changed in the hive's checkout.";
    expect(refusalForPhone(text)).toBe(text);
  });

  it("takes the log and the commands out of the restarting event, and passes every other event on", () => {
    const restarting = { toCommit: NEXT, count: 1, install: false, limitMs: 1000, logPath: `${SECRET}\\r.log`, commands: [`cd "${SECRET}"`] };
    expect(eventForPhone({ type: "restart.updated", restarting })).toEqual({
      type: "restart.updated", restarting: { ...restarting, logPath: null, commands: [] },
    });
    const plain: HiveEvent = { type: "restart.updated" };
    expect(eventForPhone(plain)).toBe(plain);
  });
});
