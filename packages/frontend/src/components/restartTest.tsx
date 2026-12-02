// Shared by the restart tests: a stand-in for the event stream that a test can fire into.
import { useEffect, useRef } from "react";
import type { HiveEvent } from "@hive/shared";

export const stream = {
  events: new Set<(event: HiveEvent) => void>(),
  opens: new Set<() => void>(),
  fire(event: HiveEvent) {
    for (const l of [...this.events]) l(event);
  },
  open() {
    for (const l of [...this.opens]) l();
  },
};

export function useHiveEvents(handler: (event: HiveEvent) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const l = (e: HiveEvent) => ref.current(e);
    stream.events.add(l);
    return () => void stream.events.delete(l);
  }, []);
}
export function useStreamOpen(handler: () => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const l = () => ref.current();
    stream.opens.add(l);
    return () => void stream.opens.delete(l);
  }, []);
}
