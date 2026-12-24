// One full test suite at a time across the hive (docs/changelog/2026-12-23-one-test-suite-at-a-time.md): a landing's, and
// the ones developers and reviewers ask for with `run_tests`. Two suites on one machine slow each other down, and tests
// that pass alone then fail on their time limits.
import { runToEnd, stoppedRun, type RunResult } from "./apps";

/** A suite to run. */
export interface SuiteRun {
  command: string;
  cwd: string;
  timeoutMs: number;
  signal: AbortSignal;
  /** A landing goes before the sessions' runs that still wait: it holds its project's main. */
  landing?: boolean;
  /** Called when the run has to wait for another. */
  onWait?: () => void;
  /** Called as the suite starts. */
  onStart?: () => void;
}

interface Waiting {
  run: SuiteRun;
  start: () => void;
}

export class TestQueue {
  private running = false;
  private waiting: Waiting[] = [];

  constructor(private exec: typeof runToEnd = runToEnd) {}

  /** Runs the suite in its turn. Its time limit counts from its own start. Aborted while it waits, it never starts. */
  async run(run: SuiteRun): Promise<RunResult> {
    if (run.signal.aborted) return stoppedRun();
    if (this.running) {
      const mine = await this.turn(run);
      if (!mine) return stoppedRun();
    }
    this.running = true;
    run.onStart?.();
    try {
      return await this.exec(run.command, run.cwd, run.timeoutMs, run.signal);
    } finally {
      this.running = false;
      this.waiting.shift()?.start();
    }
  }

  /** Waits in line: true when it's this run's turn, with the line held for it, and false once it's aborted. */
  private turn(run: SuiteRun): Promise<boolean> {
    return new Promise((resolve) => {
      const entry: Waiting = {
        run,
        start: () => {
          run.signal.removeEventListener("abort", leave);
          // Held at once, so a run that asks before this one goes on can't slip in between.
          this.running = true;
          resolve(true);
        },
      };
      const leave = () => {
        this.waiting = this.waiting.filter((w) => w !== entry);
        resolve(false);
      };
      run.signal.addEventListener("abort", leave, { once: true });
      const before = run.landing ? this.waiting.findIndex((w) => !w.run.landing) : -1;
      this.waiting.splice(before < 0 ? this.waiting.length : before, 0, entry);
      run.onWait?.();
    });
  }
}
