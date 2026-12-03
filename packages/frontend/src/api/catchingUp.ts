// Whether the phone app is catching up: a reopened event stream has waited 2 s without opening
// (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, The "Catching up…" line). `api/events.ts` writes
// it; the line under the phone's header reads it. A store of its own, so the many tests that mock `api/events` need no
// new export.
import { useSyncExternalStore } from "react";

let catchingUp = false;
const listeners = new Set<() => void>();

/** Set by `api/events.ts` only. */
export function setCatchingUp(value: boolean): void {
  if (catchingUp === value) return;
  catchingUp = value;
  for (const listener of [...listeners]) listener();
}

export function isCatchingUp(): boolean {
  return catchingUp;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** True while a reopened stream has waited 2 s without opening; false on the desktop, which never reopens. */
export function useCatchingUp(): boolean {
  return useSyncExternalStore(subscribe, isCatchingUp, () => false);
}
