import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useHiveEvents } from "../api/events";

/** How many cards are in the bin, for ☰'s link: read as the menu opens, and kept while it's open. Null until it's known. */
export function useBinCount(open: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    let here = true;
    api.bin().then((entries) => here && setCount(entries.length), () => {});
    return () => {
      here = false;
    };
  }, [open]);
  useHiveEvents((event) => {
    if (event.type === "bin.updated") setCount(event.count);
  });
  return count;
}
