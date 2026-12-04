import { useCallback, useEffect, useState } from "react";

/** Which Home entries are open, and the one way to open or close one. */
export interface OpenEntries {
  isOpen: (id: string) => boolean;
  setOpen: (id: string, open: boolean) => void;
}

/**
 * The Home page's open entries (docs/specs/2026-12-04-collapsed-entries-on-home.md, Which entries are open): a set of
 * card ids, in memory only. The page holds it, so it outlives live updates, the phone's By status / By project switch
 * and a resize across 40rem, which re-mount the entries; it dies when you leave Home. An id that leaves `ids` is
 * dropped, so a card that comes back arrives collapsed.
 */
export function useOpenEntries(ids: readonly string[]): OpenEntries {
  const [open, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());

  const key = ids.join("\n");
  useEffect(() => {
    const listed = new Set(key === "" ? [] : key.split("\n"));
    setOpenIds((prev) => {
      const kept = [...prev].filter((id) => listed.has(id));
      return kept.length === prev.size ? prev : new Set(kept);
    });
  }, [key]);

  const isOpen = useCallback((id: string) => open.has(id), [open]);
  const setOpen = useCallback((id: string, next: boolean) => {
    setOpenIds((prev) => {
      if (prev.has(id) === next) return prev;
      const copy = new Set(prev);
      if (next) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  }, []);
  return { isOpen, setOpen };
}
