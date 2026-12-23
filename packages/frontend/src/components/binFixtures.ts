import type { BinCardResult, BinEntry } from "@hive/shared";

/** A card in the bin since 14:58 local time, until 15:58. */
export function binEntry({ card, ...over }: Partial<Omit<BinEntry, "card">> & { card?: Partial<BinEntry["card"]> } = {}): BinEntry {
  return {
    card: { id: "c1", projectId: "p1", title: "Printer font", lane: "build", onMain: false, ...card },
    binnedAt: new Date(2026, 11, 24, 14, 58).toISOString(), goesAt: new Date(2026, 11, 24, 15, 58).toISOString(),
    stopped: null, paused: false, branches: [], ideas: [], ...over,
  };
}

/** What Delete card answers. */
export const binned = (over: Parameters<typeof binEntry>[0] = {}): BinCardResult => ({ entry: binEntry(over) });
