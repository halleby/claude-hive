import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A card's read that loads once, then again when `load()` is called, one fetch at a time: a call while one is under way
 * is folded into a single fetch that follows it, so a burst of events never piles up requests. The value resets when
 * `id` changes, and an answer for the card you left is dropped. Shared by the Tokens and History pages.
 */
export function useOneAtATime<T>(id: string | undefined, fetcher: (id: string) => Promise<T>, failure: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One record per id: the card you left keeps its own, so its late answer neither shows nor holds the new card up.
  const run = useRef({ busy: false, again: false });
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const load = useCallback(() => {
    if (!id) return;
    const mine = run.current;
    if (mine.busy) {
      mine.again = true;
      return;
    }
    mine.busy = true;
    fetchRef
      .current(id)
      .then(
        (value) => {
          if (mine !== run.current) return;
          setData(value);
          setError(null);
        },
        (err: unknown) => {
          if (mine === run.current) setError(err instanceof Error ? err.message : failure);
        },
      )
      .finally(() => {
        mine.busy = false;
        if (mine.again && mine === run.current) {
          mine.again = false;
          load();
        }
      });
  }, [id, failure]);

  useEffect(() => {
    run.current = { busy: false, again: false };
    setData(null);
    setError(null);
    load();
  }, [load]);

  return { data, error, load };
}
