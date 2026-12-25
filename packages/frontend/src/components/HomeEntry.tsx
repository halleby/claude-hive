import type { PaneFoot } from "./EntryShell";
import { ForYouChatEntry } from "./ForYouChatEntry";
import { ForYouEntry } from "./ForYouEntry";
import { entryKey, type HomeEntryOf } from "./forYou";
import type { OpenEntries } from "./openEntries";

interface Props {
  entry: HomeEntryOf;
  nowMs: number;
  /** Home's open entries, held by the page. */
  openEntries: OpenEntries;
  showProject?: boolean;
  /** One card at a time: the entry is always open, with Later at its foot. */
  pane?: PaneFoot;
  /** What a press on the entry did (homeReceipt.ts). */
  onDone?: (receipt: string) => void;
}

/** One of Home's entries, on the desktop and the phone alike: a card that waits for you, or a project chat that asks. */
export function HomeEntry({ entry, nowMs, openEntries, showProject, pane, onDone }: Props) {
  const key = entryKey(entry);
  const shared = {
    nowMs,
    showProject,
    pane,
    open: openEntries.isOpen(key),
    onOpenChange: (open: boolean) => openEntries.setOpen(key, open),
  };
  return entry.kind === "card" ? (
    <ForYouEntry item={entry.item} onDone={onDone} {...shared} />
  ) : (
    <ForYouChatEntry chat={entry.chat} {...shared} />
  );
}
