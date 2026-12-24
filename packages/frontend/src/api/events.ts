import { useEffect, useRef } from "react";
import type { HiveEvent } from "@hive/shared";
import { api } from "./client";
import { setCatchingUp } from "./catchingUp";

export { useCatchingUp } from "./catchingUp";

type Listener = (event: HiveEvent) => void;

/** What an open listener is told: the page's first open, or one after a gap (a reconnect or a reopen). */
export interface StreamOpen {
  first: boolean;
}
type OpenListener = (open: StreamOpen) => void;

const listeners = new Set<Listener>();
const openListeners = new Set<OpenListener>();
const errorListeners = new Set<() => void>();
// EventSource's readyState values, as numbers so a stand-in without the class constants reads the same.
const SOURCE_CONNECTING = 0;
const SOURCE_OPEN = 1;
const SOURCE_CLOSED = 2;
/** A reopen asked for less than this after the stream opened does nothing: a tap and a return arrive together. */
export const REOPEN_QUIET_MS = 2000;
/** A reopened stream that hasn't opened after this shows "Catching up…" on the phone. */
export const CATCH_UP_AFTER_MS = 2000;
let presenceListening = false;
let source: EventSource | null = null;
/** When the current source last opened, or null while it hasn't. */
let openedAt: number | null = null;
/** The page has seen an open on some stream, so every later open follows a gap. */
let everOpened = false;
/** The phone app is out of the front: no subscriber opens a stream until the next reopenStream(). */
let paused = false;
let catchUpTimer: ReturnType<typeof setTimeout> | null = null;

/** This page's id on the event stream. The server counts a tab as in front from the presence posted under it. */
// Built from getRandomValues: crypto.randomUUID is missing on plain http, where it would throw at load and leave a phone
// over Meshnet a blank page.
export const TAB_ID = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

let lastPosted: boolean | null = null;
/** The mockup's viewer shows in this tab, which then never counts as the hive's page in front. */
let outOfFront = false;

function inFront(): boolean {
  return !outOfFront && document.visibilityState === "visible" && document.hasFocus();
}

/**
 * While on, this tab posts `inFront: false`, also while it has the focus: the mockup's viewer sets it, so a
 * notification still arrives while you compare versions
 * (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md, Notifications). Each call posts at once when the
 * value changed, so StrictMode's double mount posts only what changed.
 */
export function setOutOfFront(on: boolean): void {
  outOfFront = on;
  postPresence(true);
}

/** Tell the server whether the page is in front. A failed post is dropped: the next change or reconnect posts again. */
function postPresence(onlyIfChanged: boolean) {
  const value = inFront();
  if (onlyIfChanged && value === lastPosted) return;
  lastPosted = value;
  void api.presence({ tab: TAB_ID, inFront: value }).catch(() => {});
}

function clearCatchUp() {
  if (catchUpTimer !== null) clearTimeout(catchUpTimer);
  catchUpTimer = null;
  setCatchingUp(false);
}

/** Closes the current stream, if any, with its handlers dropped first so nothing it does reaches the page. */
function dropSource() {
  const old = source;
  source = null;
  openedAt = null;
  clearCatchUp();
  if (!old) return;
  old.onopen = null;
  old.onerror = null;
  old.onmessage = null;
  old.close();
}

// One EventSource for the page's whole life. Closing and reopening it on every route change (twice under
// StrictMode) lost events in practice, so it stays open and reconnects on its own if the hive restarts. The phone app
// is the exception: it closes the stream while it's hidden and opens a fresh one when it's back or a notification is
// tapped (pauseStream, reopenStream), since Android can leave a background stream that looks open but is dead. Those
// two triggers are rare, and every open refetches, so nothing is lost
// (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md).
function ensureSource() {
  if (paused || source || typeof EventSource === "undefined") return;
  const own = new EventSource(`/api/events?tab=${encodeURIComponent(TAB_ID)}`);
  source = own;
  openedAt = null;
  if (!presenceListening) {
    presenceListening = true;
    const changed = () => postPresence(true);
    document.addEventListener("visibilitychange", changed);
    window.addEventListener("focus", changed);
    window.addEventListener("blur", changed);
  }
  own.onerror = () => {
    // A refused stream (a 401 after the phone was signed out) is closed for good by the browser: drop it, so the next
    // subscriber opens a fresh one. A plain disconnect reconnects on its own.
    if (own.readyState === SOURCE_CLOSED && source === own) source = null;
    for (const listener of [...errorListeners]) listener();
  };
  own.onopen = () => {
    openedAt = Date.now();
    clearCatchUp();
    // The server forgets a tab whose stream closed, so every (re)connect says where the page stands.
    postPresence(false);
    const first = !everOpened;
    everOpened = true;
    for (const listener of [...openListeners]) listener({ first });
  };
  own.onmessage = (message) => {
    let event: HiveEvent;
    try {
      event = JSON.parse(message.data) as HiveEvent;
    } catch {
      return;
    }
    for (const listener of listeners) listener(event);
  };
}

/**
 * The phone app left the front: close the stream and keep it closed, so no subscriber that mounts meanwhile opens one,
 * until the next reopenStream(). Closing fires no error, so the error listeners aren't called.
 */
export function pauseStream(): void {
  paused = true;
  dropSource();
}

/**
 * The phone app is back in front, or a notification was tapped: end any pause and open a fresh stream, whose open
 * refetches every page. A stream that is connecting, or opened less than REOPEN_QUIET_MS ago, is kept, so a tap and the
 * return it causes open one stream. Any other is closed first, since it may look open and be dead. A reopened stream
 * that hasn't opened after CATCH_UP_AFTER_MS turns catching-up on until it opens.
 */
export function reopenStream(): void {
  if (typeof EventSource === "undefined") return;
  if (!paused && source) {
    if (source.readyState === SOURCE_CONNECTING) return;
    if (source.readyState === SOURCE_OPEN && openedAt !== null && Date.now() - openedAt < REOPEN_QUIET_MS) return;
  }
  paused = false;
  dropSource();
  ensureSource();
  const own = source;
  if (!own) return;
  catchUpTimer = setTimeout(() => {
    catchUpTimer = null;
    if (source === own && openedAt === null) setCatchingUp(true);
  }, CATCH_UP_AFTER_MS);
}

/** Subscribe to the one shared event stream. Returns the unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  ensureSource();
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Called each time the stream (re)connects, so a page can refetch what it may have missed. `first` is true on the
 * page's first open only; every later open follows a gap, in which events were lost.
 */
export function onStreamOpen(listener: OpenListener): () => void {
  openListeners.add(listener);
  ensureSource();
  return () => {
    openListeners.delete(listener);
  };
}

/**
 * Called each time the stream errors: a drop that reconnects, or a refusal that closes it (the gate re-reads whether
 * the phone is still paired). Returns the unsubscribe function.
 */
export function onStreamError(listener: () => void): () => void {
  errorListeners.add(listener);
  ensureSource();
  return () => {
    errorListeners.delete(listener);
  };
}

/** Call `handler` for every event; the handler may change between renders. */
export function useHiveEvents(handler: Listener) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((event) => ref.current(event)), []);
}

/** Call `handler` each time the event stream (re)connects, with whether it's the page's first open. */
export function useStreamOpen(handler: (open: StreamOpen) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => onStreamOpen((open) => ref.current(open)), []);
}
