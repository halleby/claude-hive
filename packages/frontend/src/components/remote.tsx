// The phone's way in over Meshnet (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The phone's way in).
// On a loopback hostname the gate renders the app at once and asks nothing, so the desktop stays as it is.
// Nothing here uses an API that only a secure context has: over plain http the page runs without them.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import type { PairResult, PairStatus } from "@hive/shared";
import { api, onNotPaired, setMockupKey } from "../api/client";
import { onStreamError, onStreamOpen } from "../api/events";
import { CantReach, Pair, Trust } from "../pages/Pair";
import { startPhoneApp } from "./phoneApp";

export interface RemoteState {
  /** The page was opened over Meshnet, by a paired phone. */
  remote: boolean;
  /** The phone's key for mockup reads; null on the desktop. */
  mockupKey: string | null;
}

export const RemoteContext = createContext<RemoteState>({ remote: false, mockupKey: null });

export function useRemote(): RemoteState {
  return useContext(RemoteContext);
}

/** The desktop's own hostnames: the gate never asks there. */
export function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** The worker gives a navigation 4 s; the gate's first read and Try again give the hive the same. */
const FIRST_READ_MS = 4000;

const PAIR_PATH = /^\/pair\/([^/]+)\/?$/;

interface Props {
  children: ReactNode;
  /** The hostname the page was opened on. Tests set it; the page reads its own. */
  hostname?: string;
  /** The scheme it was opened with, "http:" or "https:". Tests set it; the page reads its own. */
  protocol?: string;
}

/**
 * Wraps the routes inside BrowserRouter, above the providers that call the API. Off loopback it reads GET /api/pair
 * first: a paired phone gets the app, any other gets the Pair page. Only an answer from the hive changes the screen,
 * so a read that fails (Meshnet asleep, the hive restarting) leaves what's shown. Off loopback over plain http, it shows
 * only the Trust page and asks nothing: the hive answers a phone over https, with its own CA, which the phone trusts
 * first.
 */
export function RemoteGate({ children, hostname = window.location.hostname, protocol = window.location.protocol }: Props) {
  if (isLoopbackHost(hostname)) return <>{children}</>;
  if (protocol !== "https:") return <PlainHttp />;
  return <PhoneGate>{children}</PhoneGate>;
}

/** The Trust page, linking on to the same path over https, so a pairing link opened over http still pairs. */
function PlainHttp() {
  const { pathname, search } = useLocation();
  return <Trust host={window.location.host} path={`${pathname}${search}`} />;
}

function PhoneGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const code = PAIR_PATH.exec(pathname)?.[1] ?? null;
  const [status, setStatus] = useState<PairStatus | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  // Set by a pairing done on this page, until Go to Home reads the status again.
  const [justPaired, setJustPaired] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const shown = useRef(false);
  const holding = useRef(false);
  holding.current = justPaired;

  const read = useCallback(async () => {
    let next: PairStatus;
    try {
      next = await api.pairStatus({ timeoutMs: FIRST_READ_MS });
    } catch {
      if (!shown.current) setUnreachable(true);
      return;
    }
    shown.current = true;
    setUnreachable(false);
    setMockupKey(next.paired && next.mockupKey ? next.mockupKey : null);
    setStatus(next);
    if (next.paired) setJustPaired(false);
  }, []);

  useEffect(() => {
    void read();
  }, [read]);

  // The link's code is posted once, whatever StrictMode does to the effect.
  const posted = useRef<string | null>(null);
  const paired = status?.paired === true;
  useEffect(() => {
    if (code === null || paired || status === null || !status.remote || posted.current === code) return;
    posted.current = code;
    api.pair({ code }).then(
      (result) => {
        setLinkError(null);
        setMockupKey(result.mockupKey);
        setJustPaired(true);
      },
      (err: unknown) => setLinkError(err instanceof Error ? err.message : "Could not pair this phone."),
    );
  }, [code, paired, status]);

  // A request answered 401 with paired: false: the phone was signed out, or its row is gone.
  useEffect(() => onNotPaired(() => void read()), [read]);

  // While the app is shown: its event stream failing to reopen, or opening again, and the page coming back to the
  // front, each read the status again. Subscribing earlier would open the stream before the phone is paired.
  useEffect(() => {
    if (!paired) return;
    const again = () => void read();
    const offError = onStreamError(again);
    const offOpen = onStreamOpen(again);
    return () => {
      offError();
      offOpen();
    };
  }, [paired, read]);

  // The first read can fail (the phone woke before Meshnet did): keep trying while nothing is shown.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && !holding.current) void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [read]);

  // Once paired, the phone becomes an installable app: manifest, worker, install offer, status bar colour.
  const active = status?.remote === true && paired && !justPaired;
  useEffect(() => {
    if (active) startPhoneApp(navigate);
  }, [active, navigate]);

  const mockupKey = status?.paired ? (status.mockupKey ?? null) : null;
  const value = useMemo<RemoteState>(() => ({ remote: true, mockupKey }), [mockupKey]);

  function paidWith(result: PairResult) {
    setMockupKey(result.mockupKey);
    setLinkError(null);
    setJustPaired(true);
  }

  function goHome() {
    navigate("/");
    void read();
  }

  if (status === null) return unreachable ? <CantReach onRetry={() => void read()} /> : null;
  // Loopback's own answer on a non-loopback name (an alias of this machine): the desktop, as it is.
  if (!status.remote) return <>{children}</>;
  if (paired && !justPaired) return <RemoteContext.Provider value={value}>{children}</RemoteContext.Provider>;
  return (
    <Pair
      signedOut={status.signedOut}
      expired={status.expired}
      linkError={linkError}
      paired={justPaired}
      onPaired={paidWith}
      onHome={goHome}
    />
  );
}
