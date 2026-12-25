import { useEffect, useState } from "react";
import { MACHINE_KEPT_MS, MACHINE_SAMPLE_MS, type MachineHistory, type MachineSample } from "@hive/shared";
import { api } from "../api/client";

/** Reads now and every 5 s while the page is on screen. The last answer stays, `stale`, while reads fail. */
function useEvery5s<T>(read: () => Promise<T>): { value: T | null; stale: boolean } {
  const [state, setState] = useState<{ value: T | null; stale: boolean }>({ value: null, stale: false });
  useEffect(() => {
    let here = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      read().then(
        (value) => here && setState({ value, stale: false }),
        () => here && setState((prev) => ({ ...prev, stale: true })),
      );
    };
    load();
    const timer = setInterval(load, MACHINE_SAMPLE_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      here = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [read]);
  return state;
}

const readStatus = () => api.machine();
const readHistory = () => api.machineHistory();

/** The computer's CPU, memory and phone on adb, fresh while what shows them is mounted. */
export const useMachine = () => useEvery5s(readStatus);
/** The last hour of samples, fresh while the Computer page is open. */
export const useMachineHistory = () => useEvery5s<MachineHistory>(readHistory);

/** "24.9 of 32 GB" for a share of the memory. */
export function memoryWords(percent: number, bytes: number): string {
  const total = bytes / 2 ** 30;
  return `${((total * percent) / 100).toFixed(1)} of ${Math.round(total)} GB`;
}

export interface Point {
  /** The middle of the point's stretch, in milliseconds. */
  at: number;
  percent: number;
}

const POINT_MS = 30_000;

/** The last hour's figures as 30-second averages, oldest first. A stretch with no figure has no point. */
export function hourPoints(samples: readonly MachineSample[], what: "cpu" | "memory", now: number): Point[] {
  const stretches = new Map<number, number[]>();
  for (const s of samples) {
    const figure = s[what];
    if (figure === null || s.at <= now - MACHINE_KEPT_MS) continue;
    const key = Math.floor(s.at / POINT_MS);
    stretches.set(key, [...(stretches.get(key) ?? []), figure]);
  }
  return [...stretches].map(([key, figures]) => ({
    at: (key + 0.5) * POINT_MS, percent: Math.round(figures.reduce((a, b) => a + b, 0) / figures.length),
  }));
}

/** The points split where the computer slept or the log stopped, so no line is drawn over a gap. */
export function runsOf(points: readonly Point[]): Point[][] {
  const runs: Point[][] = [];
  for (const p of points) {
    const run = runs.at(-1);
    if (run && p.at - run.at(-1)!.at <= 2 * POINT_MS) run.push(p);
    else runs.push([p]);
  }
  return runs;
}
