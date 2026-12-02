// The restart's gate (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, No new turn starts, and
// Waiting for what's running). While it's up, every turn that would start is held. It also counts the work in flight
// that has no turn: an ended turn's end handler and what it starts, a move, Build bringing in main, Land on main's
// checks, a delete, a project's removal, a rulebook Save. The hive restarts only once that count is back at zero, so
// nothing is cut off mid-git.

export class RestartGate {
  private isUp = false;
  private isClosing = false;
  private count = 0;
  private settledWaiters: (() => void)[] = [];
  private listeners = new Set<() => void>();
  /**
   * How many sessions run now, cards' and chats': the held note's "once N sessions finish". The restart controller sets
   * it; without one, none.
   */
  liveCount: () => number = () => 0;

  /** No new turn starts while it's up. */
  get up(): boolean {
    return this.isUp;
  }

  raise(): void {
    if (this.isUp) return;
    this.isUp = true;
    this.changed();
  }

  lower(): void {
    this.isClosing = false;
    if (!this.isUp) return;
    this.isUp = false;
    this.changed();
  }

  /**
   * The hand-over is under way: no new work may start, since the exit would cut it off mid-git. The API refuses
   * everything but the restart's own routes and the event stream, and Land on main queues without its checks.
   */
  get closing(): boolean {
    return this.isClosing;
  }

  close(): void {
    this.isClosing = true;
  }

  /** The hand-over didn't happen after all (work started meanwhile, or it failed): new work may start again. */
  open(): void {
    this.isClosing = false;
  }

  /** How many pieces of work are in flight. */
  get inFlight(): number {
    return this.count;
  }

  /**
   * Work starts: call the returned function once it has ended, however it ends. Calling it again does nothing, so a
   * `finally` and an early return can't count it off twice.
   */
  begin(): () => void {
    this.count++;
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.count--;
      if (this.count === 0) {
        const waiting = this.settledWaiters;
        this.settledWaiters = [];
        for (const resolve of waiting) resolve();
      }
      this.changed();
    };
  }

  /** Counts a promise in flight until it settles, and hands it back. */
  track<T>(promise: Promise<T>): Promise<T> {
    const end = this.begin();
    promise.then(end, end);
    return promise;
  }

  /** Resolves once nothing is in flight: at once when nothing is. */
  settled(): Promise<void> {
    if (this.count === 0) return Promise.resolve();
    return new Promise((resolve) => this.settledWaiters.push(resolve));
  }

  /** Called on every raise, lower and end of work. Returns its removal. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // a listener's failure is its own
      }
    }
  }
}
