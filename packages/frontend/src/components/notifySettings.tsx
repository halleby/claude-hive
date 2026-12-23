import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SettingsResponse } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";

interface NotifySettings {
  settings: SettingsResponse | null;
  /** The last load failed; what was loaded before it stays. */
  failed: boolean;
  reload: (options?: { check?: boolean }) => Promise<void>;
  set: (settings: SettingsResponse) => void;
}

const NONE: NotifySettings = { settings: null, failed: false, reload: async () => {}, set: () => {} };
const NotifyContext = createContext<NotifySettings>(NONE);

/** The notification settings and status the hive holds, kept fresh from the event stream. Outside a provider: null. */
export function useNotifySettings(): NotifySettings {
  return useContext(NotifyContext);
}

export function NotifySettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  // An event that lands while a load is in flight is newer than that load's answer.
  const counter = useRef(0);

  const reload = useCallback(async (options?: { check?: boolean }) => {
    const mine = ++counter.current;
    try {
      const next = await api.settings(options?.check ? { check: true } : undefined);
      if (mine !== counter.current) return;
      setSettings(next);
      setFailed(false);
    } catch {
      if (mine === counter.current) setFailed(true);
      // Keeps what it has; the next event or reconnect brings the state.
    }
  }, []);

  const set = useCallback((next: SettingsResponse) => {
    counter.current++;
    setSettings(next);
    setFailed(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useStreamOpen(() => void reload());
  useHiveEvents((event) => {
    if (event.type === "settings.updated") set(event.settings);
  });

  const value = useMemo(() => ({ settings, failed, reload, set }), [settings, failed, reload, set]);
  return <NotifyContext.Provider value={value}>{children}</NotifyContext.Provider>;
}
