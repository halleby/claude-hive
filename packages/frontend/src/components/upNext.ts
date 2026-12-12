// Up next (docs/changelog/2026-12-12-up-next.md): the ideas to start next, kept fresh from the event stream, with Rank
// again and Settings' Auto mode.
import { useCallback, useEffect, useRef, useState } from "react";
import type { UpNextView } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";

export interface UpNextState {
  /** Null until the first read answers. */
  view: UpNextView | null;
  /** Why the last press (Rank again, Auto mode) failed; null while all is well. */
  error: string | null;
  /** Why the last read failed; null once a read answers. */
  loadError: string | null;
  /** Rank again is pressed and hasn't answered yet. */
  pressing: boolean;
  rankAgain: () => Promise<void>;
  setAuto: (on: boolean) => Promise<void>;
}

export function useUpNext(): UpNextState {
  const [view, setView] = useState<UpNextView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pressing, setPressing] = useState(false);
  // An event that lands while a read is in flight is newer than that read's answer.
  const counter = useRef(0);

  const load = useCallback(async () => {
    const mine = ++counter.current;
    try {
      const next = await api.upNext();
      if (mine === counter.current) {
        setView(next);
        setLoadError(null);
      }
    } catch (err) {
      if (mine === counter.current) setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type !== "upNext.updated") return;
    counter.current++;
    setView(event.upNext);
  });

  const rankAgain = useCallback(async () => {
    setPressing(true);
    setError(null);
    try {
      const next = await api.rankUpNext();
      counter.current++;
      setView(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPressing(false);
    }
  }, []);

  const setAuto = useCallback(async (on: boolean) => {
    setError(null);
    try {
      const next = await api.setAutoMode(on);
      counter.current++;
      setView(next);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  return { view, error, loadError, pressing, rankAgain, setAuto };
}
