// The log of the computer's CPU and memory (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md): a
// sample every 5 s, the last hour kept in memory. It runs all the time, since an hour can't be read afterwards, and it
// starts no process: both figures come from Node's own `os`. The CPU arithmetic is Martin's (upstream 03171858).
import os from "node:os";
import { MACHINE_KEPT_MS, MACHINE_SAMPLE_MS, type MachineHistory, type MachineSample } from "@hive/shared";

interface CpuTotals {
  busy: number;
  idle: number;
}

/** user + nice + sys + irq as busy, and idle, summed over every core. */
export function cpuTotals(cpus: readonly Pick<os.CpuInfo, "times">[]): CpuTotals {
  let busy = 0;
  let idle = 0;
  for (const { times } of cpus) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return { busy, idle };
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, Math.round((100 * part) / whole))) : null);

export interface MachineDeps {
  cpus: () => readonly Pick<os.CpuInfo, "times">[];
  totalmem: () => number;
  freemem: () => number;
  platform: NodeJS.Platform;
  now: () => number;
}

const REAL: MachineDeps = {
  cpus: os.cpus, totalmem: os.totalmem, freemem: os.freemem, platform: process.platform, now: Date.now,
};

export class MachineLog {
  readonly memoryBytes: number;
  private readonly since: number;
  private samples: MachineSample[] = [];
  private last: CpuTotals;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly deps: MachineDeps = REAL) {
    this.memoryBytes = deps.totalmem();
    this.since = deps.now();
    this.last = cpuTotals(deps.cpus());
  }

  start(): void {
    this.stop();
    this.timer = setInterval(() => this.sample(), MACHINE_SAMPLE_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  sample(): void {
    const at = this.deps.now();
    const next = cpuTotals(this.deps.cpus());
    const busy = next.busy - this.last.busy;
    const cpu = percent(busy, busy + next.idle - this.last.idle);
    this.last = next;
    // On macOS freemem leaves out the memory the system can hand back, so it would read near 100% all the time.
    const memory = this.deps.platform === "darwin" ? null : percent(this.memoryBytes - this.deps.freemem(), this.memoryBytes);
    this.samples = [...this.samples.filter((s) => s.at > at - MACHINE_KEPT_MS && s.at < at), { at, cpu, memory }];
  }

  now(): MachineSample | null {
    return this.samples.at(-1) ?? null;
  }

  history(): MachineHistory {
    return { since: this.since, samples: this.samples };
  }
}
