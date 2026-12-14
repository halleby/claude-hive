// The phone on adb (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, The watcher). One TCP connection to
// adb's own server, which pushes the whole device list on every change (`host:track-devices-l`), so nothing is polled
// and no `adb devices` runs: an adb client of another version kills a running server, and the hive's adb would then
// fight Android Studio's. A refused port starts the server, at most once every 30 s, and the hive leaves it running.
import { existsSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { join } from "node:path";
import type { AdbStatus } from "@hive/shared";
import type { EventHub } from "../events";
import { FIXED_ADB_FILE, FIXED_ADB_POLL_MS, FixedAdb } from "./fixed";
import { adbPort, findAdb } from "./find";
import { parseDeviceLines } from "./parse";
import { startAdbServer } from "./startServer";

const REQUEST = "host:track-devices-l";

/** adb's frame: four hex digits of length, then the text. */
export function adbFrame(text: string): string {
  return Buffer.byteLength(text).toString(16).padStart(4, "0") + text;
}

const HEX4 = /^[0-9a-fA-F]{4}$/;

export interface AdbWatcherOptions {
  hub: Pick<EventHub, "emit">;
  /** The database's folder, where a `fixed-adb.json` stands in for adb's server. */
  dataDir: string;
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  /** adb's server port; else `ANDROID_ADB_SERVER_PORT`, else 5037. */
  port?: number;
  /** The adb program, or null for none; else `findAdb`, looked up again before each start. */
  adbPath?: string | null;
  /** Starts adb's server; else `adb start-server`. Never throws. */
  startServer?: (adbPath: string) => Promise<void>;
  /** The wait before each new connection after a failure. */
  retryMs?: number;
  /** The least time between two server starts. */
  startEveryMs?: number;
  /** How long the server may take to answer the request. */
  answerMs?: number;
  /** How often a `fixed-adb.json` is read. */
  fixedPollMs?: number;
  log?: (message: string) => void;
}

/** Why a connection ended, with the code of a socket error. */
type Down = { reason: string; code: string | null };

export class AdbWatcher {
  private held: AdbStatus;
  private readonly port: number;
  private readonly startServer: (adbPath: string) => Promise<void>;
  private readonly retryMs: number;
  private readonly startEveryMs: number;
  private readonly answerMs: number;
  private socket: Socket | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private answerTimer: ReturnType<typeof setTimeout> | null = null;
  private lastStart: number | null = null;
  private fixed: FixedAdb | null = null;
  private stopped = true;

  constructor(private readonly options: AdbWatcherOptions) {
    this.port = options.port ?? adbPort(options.env);
    this.startServer = options.startServer ?? ((path) => startAdbServer(path));
    this.retryMs = options.retryMs ?? 2000;
    this.startEveryMs = options.startEveryMs ?? 30_000;
    this.answerMs = options.answerMs ?? 10_000;
    this.held = { found: this.adbPath() !== null, settled: false, devices: [], error: null };
  }

  status(): AdbStatus {
    return this.held;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    // A fixed file decides for the watcher's whole life: no connection and no server start.
    const fixedPath = join(this.options.dataDir, FIXED_ADB_FILE);
    if (existsSync(fixedPath)) {
      this.fixed = new FixedAdb(fixedPath, this.options.fixedPollMs ?? FIXED_ADB_POLL_MS);
      this.set(this.fixed.current());
      this.fixed.start((status) => this.set(status));
      this.options.log?.(`adb: ${FIXED_ADB_FILE} stands in for adb's server.`);
      return;
    }
    this.connect();
  }

  /** Closes the connection and clears every timer; adb's server keeps running. */
  stop(): void {
    this.stopped = true;
    this.fixed?.stop();
    this.fixed = null;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    socket?.destroy();
  }

  private adbPath(): string | null {
    if (this.options.adbPath !== undefined) return this.options.adbPath;
    return findAdb(this.options.env, this.options.platform, existsSync);
  }

  private clearTimers(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.answerTimer) clearTimeout(this.answerTimer);
    this.retryTimer = null;
    this.answerTimer = null;
  }

  /** Holds the status, and tells the page only when it changed. */
  private set(next: AdbStatus): void {
    if (JSON.stringify(next) === JSON.stringify(this.held)) return;
    this.held = next;
    this.options.hub.emit({ type: "adb.updated" });
  }

  private connect(): void {
    if (this.stopped) return;
    const socket = connect({ host: "127.0.0.1", port: this.port });
    this.socket = socket;
    let buffer: Buffer = Buffer.alloc(0);
    let answered = false;
    let down: Down | null = null;
    const fail = (reason: string) => {
      down ??= { reason, code: null };
      socket.destroy();
    };
    this.answerTimer = setTimeout(() => fail(`it didn't answer within ${this.answerMs / 1000} s`), this.answerMs);
    this.answerTimer.unref?.();

    socket.on("connect", () => socket.write(adbFrame(REQUEST)));
    socket.on("data", (chunk: Buffer) => {
      buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
      for (;;) {
        if (!answered) {
          if (buffer.length < 4) return;
          const head = buffer.subarray(0, 4).toString("latin1");
          if (head === "OKAY") {
            answered = true;
            buffer = buffer.subarray(4);
            continue;
          }
          if (head !== "FAIL") return fail(`it answered ${JSON.stringify(head)}`);
          if (buffer.length < 8) return;
          const size = buffer.subarray(4, 8).toString("latin1");
          if (!HEX4.test(size)) return fail("it answered FAIL");
          const length = parseInt(size, 16);
          if (buffer.length < 8 + length) return;
          return fail(`it answered FAIL: ${buffer.subarray(8, 8 + length).toString("utf8")}`);
        }
        if (buffer.length < 4) return;
        const size = buffer.subarray(0, 4).toString("latin1");
        if (!HEX4.test(size)) return fail(`it sent a message without a length: ${JSON.stringify(size)}`);
        const length = parseInt(size, 16);
        if (buffer.length < 4 + length) return;
        const text = buffer.subarray(4, 4 + length).toString("utf8");
        buffer = buffer.subarray(4 + length);
        if (this.answerTimer) clearTimeout(this.answerTimer);
        this.answerTimer = null;
        this.set({ found: true, settled: true, devices: parseDeviceLines(text), error: null });
      }
    });
    socket.on("error", (err: NodeJS.ErrnoException) => {
      down ??= { reason: err.message, code: err.code ?? null };
    });
    socket.on("close", () => {
      if (this.socket !== socket) return;
      this.socket = null;
      void this.down(down ?? { reason: "it closed the connection", code: null });
    });
  }

  private async down(down: Down): Promise<void> {
    this.clearTimers();
    if (this.stopped) return;
    if (down.code === "ECONNREFUSED") {
      const adbPath = this.adbPath();
      if (adbPath === null) {
        // No adb and no server: no item. Keep trying, so a server started later shows.
        this.set({ found: false, settled: true, devices: [], error: null });
        return this.retry();
      }
      const now = Date.now();
      if (this.lastStart === null || now - this.lastStart >= this.startEveryMs) {
        this.lastStart = now;
        this.options.log?.(`adb: no server answers on port ${this.port}, so the hive runs ${adbPath} start-server.`);
        await this.startServer(adbPath);
        // The try right after the start settles the status, whatever it finds.
        return this.connect();
      }
    }
    this.set({ found: true, settled: true, devices: [], error: down.reason });
    this.retry();
  }

  private retry(): void {
    if (this.stopped) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, this.retryMs);
    this.retryTimer.unref?.();
  }
}
