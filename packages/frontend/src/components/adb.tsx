import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AdbStatus } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { useRemote } from "./remote";

const AdbContext = createContext<AdbStatus | null>(null);

/** What adb says about phones and emulators, kept fresh from the event stream. Null until the first answer. */
export function useAdb(): AdbStatus | null {
  return useContext(AdbContext);
}

export function AdbProvider({ children }: { children: ReactNode }) {
  const { remote } = useRemote();
  const [status, setStatus] = useState<AdbStatus | null>(null);
  // An older answer never replaces a newer one.
  const counter = useRef(0);

  const load = useCallback(async () => {
    if (remote) return;
    const mine = ++counter.current;
    try {
      const next = await api.adb();
      if (mine === counter.current) setStatus(next);
    } catch {
      // The item keeps what it has; the next event or reconnect brings the state.
    }
  }, [remote]);

  useEffect(() => {
    void load();
  }, [load]);

  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type === "adb.updated") void load();
  });

  return <AdbContext.Provider value={remote ? null : status}>{children}</AdbContext.Provider>;
}
