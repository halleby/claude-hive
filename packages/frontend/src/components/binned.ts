import { useSyncExternalStore } from "react";
import type { BinEntry } from "@hive/shared";

/**
 * The card you deleted last, for the Undo line (`BinnedLine`). It is kept outside the pages, since a card deleted on its
 * own page shows the line on the Board you land on (docs/changelog/2026-12-24-deleted-cards-go-to-a-bin.md).
 */
let last: BinEntry | null = null;
const listeners = new Set<() => void>();

export function showBinned(entry: BinEntry | null): void {
  last = entry;
  for (const listener of listeners) listener();
}

export function useBinned(): BinEntry | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, () => last);
}
