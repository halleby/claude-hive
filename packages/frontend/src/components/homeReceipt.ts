/**
 * What your last press on Home did (docs/changelog/2026-12-25-home-that-leads.md). The card leaves Home when it carries
 * on, so a line takes its place and says so, until the next press. Nothing under it jumps up beneath your finger.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { entryKey, entryProject, type HomeEntryOf } from "./forYou";
import { groupOf, type EntryGroup } from "./homeFront";

export interface Receipt {
  /** The entry it was about. */
  key: string;
  title: string;
  text: string;
  /** Where its card stood: Home's group, and its project for By project. */
  group: EntryGroup;
  projectId: string;
  /** The entries that stood after it, nearest first: the line stands before the first that's still there. */
  after: string[];
}

export interface Receipts {
  /** The last press's receipt, once its card is gone; null while the card still waits for something. */
  receipt: Receipt | null;
  note: (key: string, text: string) => void;
}

const titleOf = (entry: HomeEntryOf): string => (entry.kind === "card" ? entry.item.card.title : entry.chat.chat.title);

export function useReceipts(entries: readonly HomeEntryOf[]): Receipts {
  const [last, setLast] = useState<Receipt | null>(null);
  // The list each entry was last in: Sign off answers only once main is in, long after its card has left Home.
  const lists = useRef(new Map<string, readonly HomeEntryOf[]>());
  for (const entry of entries) lists.current.set(entryKey(entry), entries);
  // Whether the card has left since the press: once it's back, the line is about an earlier wait and goes for good.
  const left = useRef(false);
  const note = useCallback((key: string, text: string) => {
    const list = lists.current.get(key) ?? [];
    const at = list.findIndex((entry) => entryKey(entry) === key);
    const entry = list[at];
    if (!entry) return;
    left.current = false;
    setLast({
      key, title: titleOf(entry), text, group: groupOf(entry), projectId: entryProject(entry), after: list.slice(at + 1).map(entryKey),
    });
  }, []);
  const gone = last !== null && !entries.some((entry) => entryKey(entry) === last.key);
  useEffect(() => {
    if (gone) left.current = true;
    else if (left.current) {
      left.current = false;
      setLast(null);
    }
  }, [gone, last]);
  return { receipt: gone ? last : null, note };
}

/** Where in `keys` the receipt's line stands: before the first entry that stood after its card, or last. */
export function receiptPlace(receipt: Receipt, keys: readonly string[]): number {
  for (const key of receipt.after) {
    const at = keys.indexOf(key);
    if (at >= 0) return at;
  }
  return keys.length;
}
