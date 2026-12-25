// The computer's CPU, memory and phone on adb, on the desktop and on a paired phone
// (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). A phone still gets nothing from /api/adb: here it
// gets only adbLabel's words and how a phone is connected, never a serial or a model.
import { adbLabel, phoneLinks, type MachineHistory, type MachineStatus } from "@hive/shared";
import type { Router } from "express";
import type { AdbWatcher } from "../adb/watcher";
import type { MachineLog } from "../machine";
import { route } from "./route";

export function machineRoutes(r: Router, machine: MachineLog | undefined, adb: Pick<AdbWatcher, "status"> | undefined): void {
  if (!machine) return;
  r.get("/machine", route((): MachineStatus => {
    const status = adb?.status();
    return {
      now: machine.now(), memoryBytes: machine.memoryBytes, phone: status?.found && status.settled ? adbLabel(status) : null,
      phoneLinks: status ? phoneLinks(status) : [],
    };
  }));
  r.get("/machine/history", route((): MachineHistory => machine.history()));
}
