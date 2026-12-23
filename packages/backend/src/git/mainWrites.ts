// The hive writes to a project's main from three places: a landing, the rulebook's Save and a step's line. Here they
// take turns (docs/changelog/2026-12-23-one-write-to-main-at-a-time.md).

/** How many of the hive's own commits on main it remembers for each project. */
const REMEMBERED = 50;

export class MainWrites {
  private last = new Map<string, Promise<unknown>>();
  private own = new Map<string, string[]>();

  /**
   * Runs `write` once every write the project got before it has ended, however it ended. Only the push or the move of
   * main belongs in it, with what builds the commit it moves main to: a landing's tests don't, since a Save would then
   * wait as long as they run.
   */
  run<T>(projectId: string, write: () => Promise<T>): Promise<T> {
    const before = this.last.get(projectId) ?? Promise.resolve();
    const mine = before.then(write, write);
    // A failed write is its caller's to report, and never the next one's.
    const settled = mine.then(() => {}, () => {});
    this.last.set(projectId, settled);
    void settled.then(() => {
      if (this.last.get(projectId) === settled) this.last.delete(projectId);
    });
    return mine;
  }

  /** The hive put this commit on main itself, and it holds only a rulebook or a step's line. */
  wrote(projectId: string, commit: string): void {
    this.own.set(projectId, [...(this.own.get(projectId) ?? []), commit].slice(-REMEMBERED));
  }

  /** Whether every one of these commits is such a write; false for none. */
  allOwn(projectId: string, commits: readonly string[]): boolean {
    const own = this.own.get(projectId) ?? [];
    return commits.length > 0 && commits.every((commit) => own.includes(commit));
  }

  forget(projectId: string): void {
    this.own.delete(projectId);
  }
}
