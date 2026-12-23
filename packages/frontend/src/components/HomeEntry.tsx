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
}

/** One of Home's entries, on the desktop and the phone alike: a card that waits for you, or a project chat that asks. */
export function HomeEntry({ entry, nowMs, openEntries, showProject }: Props) {
  const key = entryKey(entry);
  const shared = {
    nowMs,
    showProject,
    open: openEntries.isOpen(key),
    onOpenChange: (open: boolean) => openEntries.setOpen(key, open),
  };
  return entry.kind === "card" ? <ForYouEntry item={entry.item} {...shared} /> : <ForYouChatEntry chat={entry.chat} {...shared} />;
}
