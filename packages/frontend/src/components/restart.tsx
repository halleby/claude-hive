// Restart and update the hive from its page (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
// One provider holds what GET /api/restart says, the panel's open state, the restarting screen, and the reload rule.
// It reads /api/restart and shows the restarting screen on the desktop only: a phone over Meshnet gets 403 from
// /api/restart. The reload onto a new version runs on every page, a phone's too, since a paired phone may read
// /api/health (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, Following a new version).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { APP_VERSION, type RestartInfo, type RestartingScreen } from "@hive/shared";
import { api, HttpError } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { usePhoneWidth } from "./phone";
import { RestartingOverlay } from "./RestartingScreen";
import { saveUnsent } from "./unsentText";

/** sessionStorage key: the server version the page last reloaded for, so a page that can't load it never loops. */
export const RELOADED_KEY = "hive.reloadedFor";

export interface RestartValue {
  /** What the hive says; null before the first read, on a phone, and after a 403. */
  info: RestartInfo | null;
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  /** A press is in flight: the panel's buttons wait. */
  busy: boolean;
  /** The last refusal (409) or failure of a press, in the hive's words. */
  error: string | null;
  start: () => Promise<void>;
  now: () => Promise<void>;
  cancel: () => Promise<void>;
  /** Close the failed view (DELETE /api/restart while idle). */
  closeFailure: () => Promise<void>;
  /** Close Home's line (DELETE /api/restart/last). */
  closeLast: () => Promise<void>;
}

const NOTHING: RestartValue = {
  info: null,
  panelOpen: false,
  openPanel: () => {},
  closePanel: () => {},
  busy: false,
  error: null,
  start: async () => {},
  now: async () => {},
  cancel: async () => {},
  closeFailure: async () => {},
  closeLast: async () => {},
};

const RestartContext = createContext<RestartValue>(NOTHING);

/** Restart and update as the page holds it. Outside a provider nothing is shown and nothing fetched. */
export function useRestart(): RestartValue {
  return useContext(RestartContext);
}

function reloadedFor(): string | null {
  try {
    return sessionStorage.getItem(RELOADED_KEY);
  } catch {
    return null;
  }
}
function rememberReload(version: string | null) {
  try {
    if (version === null) sessionStorage.removeItem(RELOADED_KEY);
    else sessionStorage.setItem(RELOADED_KEY, version);
  } catch {
    // Without storage the guard is gone; a reload happens only when the screen showed or the version differs.
  }
}

export function RestartProvider({ children }: { children: ReactNode }) {
  const phone = usePhoneWidth();
  const [info, setInfo] = useState<RestartInfo | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restarting, setRestarting] = useState<RestartingScreen | null>(null);
  const counter = useRef(0);
  const forbidden = useRef(false);
  const shown = useRef(false);
  const phoneRef = useRef(phone);
  phoneRef.current = phone;

  const load = useCallback(async (check = false) => {
    if (phoneRef.current || forbidden.current) return;
    const mine = ++counter.current;
    try {
      const next = await api.restart(check);
      if (mine === counter.current) setInfo(next);
    } catch (err) {
      if (err instanceof HttpError && err.status === 403) {
        forbidden.current = true;
        if (mine === counter.current) setInfo(null);
      }
      // Any other failure keeps what's shown: the next event or reconnect brings the state.
    }
  }, []);

  useEffect(() => {
    if (phone) setInfo(null);
    else void load();
  }, [phone, load]);

  useHiveEvents((event) => {
    if (event.type !== "restart.updated" || phoneRef.current) return;
    if (event.restarting) {
      // The hive is about to go away: keep what it said, and expect no answer from GET after it.
      counter.current++;
      shown.current = true;
      // A plain restart keeps its version, so this one reload must not be held back by the last one's mark.
      rememberReload(null);
      setRestarting(event.restarting);
      return;
    }
    void load();
  });

  // On every reconnect of the event stream, at any width: read the version. Reload when the restarting screen showed,
  // or when the hive runs another version than this page, at most once per server version. load() itself returns at
  // once at phone width.
  useStreamOpen(() => {
    void load();
    void api
      .health()
      .then(({ version }) => {
        const differs = version !== APP_VERSION;
        if (!shown.current && !differs) return;
        if (differs && reloadedFor() === version) return;
        rememberReload(version);
        saveUnsent();
        window.location.reload();
      })
      .catch(() => {});
  });

  const openPanel = useCallback(() => {
    setPanelOpen(true);
    setError(null);
    // The panel fetches origin first, so What's new is as current as the remote.
    void load(true);
  }, [load]);
  const closePanel = useCallback(() => setPanelOpen(false), []);

  const press = useCallback(
    async (call: () => Promise<RestartInfo>) => {
      setBusy(true);
      setError(null);
      try {
        setInfo(await call());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not do that.");
        void load();
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const value = useMemo<RestartValue>(
    () => ({
      info,
      panelOpen,
      openPanel,
      closePanel,
      busy,
      error,
      start: () => press(() => api.startRestart()),
      now: () => press(() => api.restartNow()),
      cancel: () => press(() => api.cancelRestart()),
      closeFailure: () => press(() => api.cancelRestart()),
      closeLast: () => press(() => api.closeLastRestart()),
    }),
    [info, panelOpen, openPanel, closePanel, busy, error, press],
  );

  return (
    <RestartContext.Provider value={value}>
      {children}
      {restarting ? <RestartingOverlay screen={restarting} /> : null}
    </RestartContext.Provider>
  );
}
