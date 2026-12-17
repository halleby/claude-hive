// The restart panel's states (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { RESTART_STEPS } from "@hive/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/events", async () => {
  const t = await import("./restartTest");
  return { useHiveEvents: t.useHiveEvents, useStreamOpen: t.useStreamOpen, subscribe: () => () => {}, onStreamOpen: () => () => {} };
});

import { api, NO_ANSWER, NoAnswerError } from "../api/client";
import { ForYouProvider } from "./forYou";
import { Header } from "./Header";
import { RestartProvider } from "./restart";
import { restartInfo, runningTurn } from "./restartFixtures";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(api, "forYou").mockResolvedValue({ items: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function app() {
  return render(
    <MemoryRouter>
      <ForYouProvider>
        <RestartProvider>
          <Header />
        </RestartProvider>
      </ForYouProvider>
    </MemoryRouter>,
  );
}

async function openPanel(info: ReturnType<typeof restartInfo>) {
  const user = userEvent.setup();
  vi.spyOn(api, "restart").mockResolvedValue(info);
  app();
  await user.click(await screen.findByRole("button", { name: /update available|checking|restarting/i }));
  return { user, panel: await screen.findByRole("dialog", { name: "Restart and update" }) };
}

describe("the idle panel", () => {
  it("shows What's new, Running now and the footer with the lockfile note", async () => {
    const info = restartInfo({
      lockChanged: true,
      runningNow: [runningTurn({ asks: true, resumes: false })],
      landing: { cardId: "c9", title: "Landing card" },
    });
    info.origin.count = 23;
    const { panel } = await openPanel(info);
    expect(within(panel).getByText("Add the thing")).toBeTruthy();
    expect(within(panel).getAllByText("e5b07d4").length).toBeGreaterThan(0);
    expect(within(panel).getByText("and 20 more")).toBeTruthy();
    expect(within(panel).getByText("Dark theme")).toBeTruthy();
    expect(within(panel).getByText("Build · developer")).toBeTruthy();
    expect(within(panel).getByText("12 min")).toBeTruthy();
    expect(within(panel).getByText("Asks you")).toBeTruthy();
    expect(within(panel).getByText("Won't resume by itself")).toBeTruthy();
    expect(within(panel).getByText("Landing card")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Restart and update" })).toBeTruthy();
    expect(panel.textContent).toContain(
      "Running v0.1.0-131-g2c6a542 · origin/main is at e5b07d4 · package-lock.json changed, so it installs first",
    );
  });

  it("greys Restart and update under a refusal and says it", async () => {
    const { panel } = await openPanel(restartInfo({ refusal: "Can't update: a.ts and 2 more files are changed." }));
    expect((within(panel).getByRole("button", { name: "Restart and update" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel).getByRole("alert").textContent).toContain("Can't update: a.ts and 2 more files are changed.");
  });

  it("says Restart when nothing is new, and presses it", async () => {
    const info = restartInfo();
    info.origin.count = 0;
    info.origin.newCommits = [];
    const start = vi.spyOn(api, "startRestart").mockResolvedValue(restartInfo({ phase: "checking" }));
    const user = userEvent.setup();
    vi.spyOn(api, "restart").mockResolvedValue(info);
    app();
    await waitFor(() => expect(api.restart).toHaveBeenCalled());
    await user.click(await screen.findByRole("button", { name: "More" }));
    await user.click(await screen.findByRole("button", { name: /Restart and update/ }));
    const panel = await screen.findByRole("dialog", { name: "Restart and update" });
    await user.click(within(panel).getByRole("button", { name: "Restart" }));
    expect(start).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Checking the update" })).toBeTruthy();
  });

  // docs/specs/2026-12-16-say-the-hive-isn-t-answering-instead-of.md: a press that gets no answer says the hive's words.
  it("says the hive isn't answering when Restart and update gets no answer, never \"Failed to fetch\"", async () => {
    vi.spyOn(api, "startRestart").mockRejectedValue(new NoAnswerError({ cause: new TypeError("Failed to fetch") }));
    const { user, panel } = await openPanel(restartInfo());
    await user.click(within(panel).getByRole("button", { name: "Restart and update" }));
    const alert = await within(panel).findByRole("alert");
    expect(alert.textContent).toBe(NO_ANSWER);
    expect(panel.textContent).not.toContain("Failed to fetch");
  });

  it("closes on Close and on Escape", async () => {
    const { user } = await openPanel(restartInfo());
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Restart and update" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /update available/i }));
    const panel = await screen.findByRole("dialog", { name: "Restart and update" });
    expect(panel.hasAttribute("data-takes-escape")).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Restart and update" })).toBeNull();
  });
});

describe("the checking and waiting panel", () => {
  const steps = (states: string[]) =>
    RESTART_STEPS.map((id, i) => ({
      id,
      state: (states[i] ?? "todo") as "todo" | "running" | "done",
      startedAt: states[i] && states[i] !== "todo" ? new Date(Date.now() - 7_000).toISOString() : null,
      endedAt: states[i] === "done" ? new Date().toISOString() : null,
      note: id === "forward" ? "Nothing new: main is on origin/main" : null,
    }));

  it("lists the six steps, the held turns, Restart now and Cancel with their lines", async () => {
    const info = restartInfo({
      phase: "waiting",
      steps: steps(["done", "done", "done", "done", "running"]),
      runningNow: [runningTurn(), runningTurn({ id: "c2", title: "Other", resumes: false })],
      held: [{ kind: "card", id: "c3", title: "Held card", who: "product owner", since: new Date().toISOString() }],
      restartNow: { enabled: true, reason: null, cuts: 2, resumes: 1, waitsForYou: 1 },
    });
    const { panel } = await openPanel(info);
    for (const label of ["Fetch origin/main", "Move main forward", "Typecheck", "Build the page", "Wait for what's running"]) {
      expect(within(panel).getAllByText(label, { exact: false }).length).toBeGreaterThan(0);
    }
    expect(within(panel).getAllByText(/Nothing new: main is on origin\/main/).length).toBe(1);
    expect(panel.querySelectorAll("[data-icon='badges.step-done']").length).toBe(4);
    expect(panel.querySelectorAll("[data-icon='badges.working']").length).toBe(1);
    expect(within(panel).getByText("Waiting for the restart · 1")).toBeTruthy();
    expect(within(panel).getByText("Held card")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Restart now" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(within(panel).getByText("Restart now cuts 2 turns off. 1 resumes after the restart; 1 waits for you.")).toBeTruthy();
    expect(within(panel).getByText("Cancel puts main back on 2c6a542 and starts the held turns.")).toBeTruthy();
  });

  it("greys Restart now with its reason, and presses Cancel", async () => {
    const cancel = vi.spyOn(api, "cancelRestart").mockResolvedValue(restartInfo());
    const info = restartInfo({
      phase: "waiting",
      landing: { cardId: "c9", title: "x" },
      restartNow: { enabled: false, reason: "The landing always finishes first, so there's nothing to restart now.", cuts: 0, resumes: 0, waitsForYou: 0 },
    });
    const { user, panel } = await openPanel(info);
    expect((within(panel).getByRole("button", { name: "Restart now" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel).getByText(/always finishes first, so there's nothing/)).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalled();
  });

  it("says Restart now restarts once the checks pass when it was pressed while checking", async () => {
    const { panel } = await openPanel(restartInfo({ phase: "checking", nowPressed: true, steps: steps(["running"]) }));
    expect(within(panel).getByText(/restarts once the checks pass/)).toBeTruthy();
  });

  it("says what Restart now does with nothing running", async () => {
    const { panel } = await openPanel(restartInfo({ phase: "waiting" }));
    expect(within(panel).getByText("Restart now restarts as soon as nothing is in flight.")).toBeTruthy();
  });
});

describe("the failed view", () => {
  it("shows the message and output, and Close sends DELETE", async () => {
    const close = vi.spyOn(api, "cancelRestart").mockResolvedValue(restartInfo());
    const info = restartInfo({
      failure: { step: "typecheck", message: "Typecheck failed on e5b07d4. The hive keeps running 2c6a542.", output: ["error TS1", "error TS2"] },
    });
    const { user, panel } = await openPanel(info);
    expect(within(panel).getByText(/Typecheck failed on e5b07d4/)).toBeTruthy();
    expect(within(panel).getByText(/error TS1/).textContent).toContain("error TS2");
    expect(within(panel).queryByRole("button", { name: "Restart and update" })).toBeNull();
    await user.click(within(panel).getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalled();
    // Close closes the panel too, so the next click on the header notice opens it again.
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Restart and update" })).toBeNull());
  });
});
