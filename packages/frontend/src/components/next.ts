// Next (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md): the ideas to
// start next and the work it suggests, kept fresh from the event stream, with Rank again, Add, Decline and Settings'
// Auto mode.
import { useCallback, useEffect, useRef, useState } from "react";
import type { NextView } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";

export interface NextState {
  /** Null until the first read answers. */
  view: NextView | null;
  /** Why the last press (Rank again, Auto mode) failed; null while all is well. */
  error: string | null;
  /** Why the last read failed; null once a read answers. */
  loadError: string | null;
  /** Rank again is pressed and hasn't answered yet. */
  pressing: boolean;
  rankAgain: () => Promise<void>;
  setAuto: (on: boolean) => Promise<void>;
  /** Add or Decline a suggestion. A refusal throws, for the suggestion's own row to show. */
  answer: (id: string, answer: "add" | "decline") => Promise<void>;
}

export function useNext(): NextState {
  const [view, setView] = useState<NextView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pressing, setPressing] = useState(false);
  // An event that lands while a read is in flight is newer than that read's answer.
  const counter = useRef(0);

  const load = useCallback(async () => {
    const mine = ++counter.current;
    try {
      const read = await api.next();
      if (mine === counter.current) {
        setView(read);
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
    if (event.type !== "next.updated") return;
    counter.current++;
    setView(event.next);
  });

  const rankAgain = useCallback(async () => {
    setPressing(true);
    setError(null);
    try {
      const ranked = await api.rankNext();
      counter.current++;
      setView(ranked);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPressing(false);
    }
  }, []);

  const setAuto = useCallback(async (on: boolean) => {
    setError(null);
    try {
      const saved = await api.setAutoMode(on);
      counter.current++;
      setView(saved);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const answer = useCallback(async (id: string, how: "add" | "decline") => {
    const answered = how === "add" ? await api.addSuggestion(id) : await api.declineSuggestion(id);
    counter.current++;
    setView(answered);
  }, []);

  return { view, error, loadError, pressing, rankAgain, setAuto, answer };
}
