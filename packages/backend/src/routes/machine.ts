// The computer's CPU, memory and phone on adb, on the desktop and on a paired phone
// (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md). A phone still gets nothing from /api/adb: here it
// gets each device's name and how it is connected, never a serial (docs/changelog/2027-01-02-device-names-on-a-paired-phone.md).
import { adbLabel, adbNamed, phoneLinks, type MachineHistory, type MachineStatus } from "@hive/shared";
import type { Router } from "express";
import type { AdbWatcher } from "../adb/watcher";
import type { MachineLog } from "../machine";
import { route } from "./route";

export function machineRoutes(r: Router, machine: MachineLog | undefined, adb: Pick<AdbWatcher, "status"> | undefined): void {
  if (!machine) return;
  r.get("/machine", route((): MachineStatus => {
    const status = adb?.status();
    const devices = status ? adbNamed(status) : [];
    return {
      now: machine.now(), memoryBytes: machine.memoryBytes, phone: status?.found && status.settled ? adbLabel(status) : null,
      phoneLinks: status ? phoneLinks(status) : [], ...(devices.length > 0 ? { devices } : {}),
    };
  }));
  r.get("/machine/history", route((): MachineHistory => machine.history()));
}
