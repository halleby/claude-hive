/**
 * Whether the command menu is open. A module store, as the desktop's layout is (deskLayout.ts): the header's button
 * opens it from the shell, and `CommandMenu`, mounted once beside the routes, draws it and holds the key.
 */
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

function publish(next: boolean) {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const current = () => open;

export function openCommandMenu() {
  publish(true);
}

export function closeCommandMenu() {
  publish(false);
}

/** Ctrl+K's press: open it, or close it when it's open. */
export function toggleCommandMenu() {
  publish(!open);
}

export function useCommandMenuOpen(): boolean {
  return useSyncExternalStore(subscribe, current, current);
}

/** Closes the menu and tells nobody, so one test's open menu never reaches the next. */
export function resetCommandMenuForTests() {
  open = false;
}

/** Whether the browser runs on a Mac, where the key is Cmd+K and the hint says so. */
export function onMac(): boolean {
  try {
    return navigator.platform.startsWith("Mac");
  } catch {
    return false;
  }
}

/** The key as the header's hint writes it. */
export function commandMenuKeys(): string {
  return onMac() ? "⌘ K" : "Ctrl K";
}
