import { describe, expect, it } from "vitest";
import { RestartGate } from "./gate";

describe("RestartGate", () => {
  it("goes up and down, telling its listeners once per change", () => {
    const gate = new RestartGate();
    let changes = 0;
    gate.onChange(() => changes++);
    expect(gate.up).toBe(false);
    gate.raise();
    gate.raise();
    expect(gate.up).toBe(true);
    gate.lower();
    gate.lower();
    expect(gate.up).toBe(false);
    expect(changes).toBe(2);
  });

  it("counts nested work, and an end counted twice only once", () => {
    const gate = new RestartGate();
    const a = gate.begin();
    const b = gate.begin();
    expect(gate.inFlight).toBe(2);
    b();
    b();
    expect(gate.inFlight).toBe(1);
    a();
    expect(gate.inFlight).toBe(0);
  });

  it("settles only once the count is back at zero", async () => {
    const gate = new RestartGate();
    await gate.settled(); // nothing in flight: at once
    const a = gate.begin();
    let release!: () => void;
    const tracked = gate.track(new Promise<void>((resolve) => (release = resolve)));
    let settled = false;
    void gate.settled().then(() => (settled = true));
    a();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(gate.inFlight).toBe(1);
    release();
    await tracked;
    await Promise.resolve();
    expect(gate.inFlight).toBe(0);
    expect(settled).toBe(true);
  });

  it("tracks a promise that rejects, and hands the rejection back", async () => {
    const gate = new RestartGate();
    const failing = gate.track(Promise.reject(new Error("no")));
    await expect(failing).rejects.toThrow("no");
    await Promise.resolve();
    expect(gate.inFlight).toBe(0);
  });
});
