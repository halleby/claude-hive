// Whether the hive's page is in front of you (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, Presence).
// A tab counts only while its event stream is open, so a closed or crashed tab can never keep the hive quiet, and no
// heartbeat is needed.

interface Tab {
  /** The tab's open `/api/events?tab=` streams: a reconnect can overlap the stream it replaces. */
  streams: number;
  /** The page last said it's visible and focused. */
  inFront: boolean;
}

export class Presence {
  private tabs = new Map<string, Tab>();
  private leftFront = new Set<() => void>();

  /**
   * Called when no tab is in front any more: the last tab in front reported it isn't, or closed its stream. A phone's
   * held waits go out then (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md). Returns the
   * unsubscribe function.
   */
  onLeftFront(listener: () => void): () => void {
    this.leftFront.add(listener);
    return () => void this.leftFront.delete(listener);
  }

  /** Runs `change`, and tells the listeners when it took the last tab out of the front. */
  private watch(change: () => void): void {
    const before = this.anyInFront();
    change();
    if (before && !this.anyInFront()) for (const listener of [...this.leftFront]) listener();
  }

  /** A stream of the tab opened. */
  open(tab: string): void {
    const known = this.tabs.get(tab);
    if (known) known.streams++;
    else this.tabs.set(tab, { streams: 1, inFront: false });
  }

  /** A stream of the tab closed; the last one out forgets the tab. */
  close(tab: string): void {
    const known = this.tabs.get(tab);
    if (!known) return;
    this.watch(() => {
      known.streams--;
      if (known.streams <= 0) this.tabs.delete(tab);
    });
  }

  /** The page's report (POST /api/presence). A tab without an open stream changes nothing. */
  report(tab: string, inFront: boolean): void {
    const known = this.tabs.get(tab);
    if (known) this.watch(() => (known.inFront = inFront));
  }

  /** Any tab's page is in front of you. */
  anyInFront(): boolean {
    for (const tab of this.tabs.values()) if (tab.inFront) return true;
    return false;
  }
}
