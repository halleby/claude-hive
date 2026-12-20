import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppProcess, CardDetail, OnceProcess, SetupReport } from "@hive/shared";
import { api } from "../api/client";
import { resetOpenFoldsForTests } from "./openFolds";
import { RemoteContext } from "./remote";
import { TryItPanel, WorktreeFold } from "./TryItPanel";

const doneSetup: SetupReport = {
  status: "done",
  reason: null,
  copied: [".env"],
  leftOut: [],
  installed: "npm ci",
  start: [{ what: "the app", command: "PORT=5300 npm run dev", url: "http://localhost:5300" }],
  test: "npm test",
  shared: ["the dev database"],
  notes: "",
};

function detail(over: Partial<CardDetail> = {}): CardDetail {
  return {
    id: "c1",
    projectId: "p1",
    projectName: "m",
    projectColor: "blue",
    projectIcon: "anchor",
    title: "T",
    ideaTitle: "i",
    ideaText: "i",
    lane: "tryit",
    state: "needs-you",
    moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [],
    branch: "hive/c1",
    worktreePath: "/r/.claude/worktrees/c1",
    brief: null,
    mockup: null,
    spec: { path: "docs/specs/x.md", text: "# T\n\n## Outcome\n\n- You get a button\n\n## Design\n\nsecret", review: "fresh", signoffAfterReview: false, signoffAfterAnswers: false },
    specPath: "docs/specs/x.md",
    plan: null,
    build: null,
    check: null,
    setup: null,
    setupPlace: null,
    port: null,
    feedback: null,
    shipAfterCheck: false,
    checklist: null,
    apps: [],
    appStopped: false,
    once: null,
    ticks: {},
    issues: [],
    decisions: [],
    chat: [],
    pastChats: {},
    history: { plans: [], builds: [], checks: [], tryit: [] },
    pending: null,
    turnRunning: false,
    landed: null,
    landing: false,
    sendBack: null,
    amendment: null,
    fromChat: null,
    sessionCount: 0,
    waitedBy: [],
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetOpenFoldsForTests();
});

describe("TryItPanel setup", () => {
  it("offers Prepare it when there is no setup, and calls the API", async () => {
    const setup = vi.spyOn(api, "setup").mockResolvedValue({ ok: true });
    render(<TryItPanel detail={detail()} />);
    expect(screen.queryByText("/r/.claude/worktrees/c1")).toBeNull();
    expect(screen.getByText("This worktree has no local files from your checkout yet, and no command to start it on the card's ports.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Prepare it" }));
    expect(setup).toHaveBeenCalledWith("c1");
  });

  it("shows the failure reason with the button", () => {
    render(
      <TryItPanel
        detail={detail({ setup: { ...doneSetup, status: "failed", reason: "npm ci failed" } })}
       
      />,
    );
    expect(screen.getByText("npm ci failed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Prepare it" })).toBeInTheDocument();
  });

  it("shows Preparing… without a button while it runs", () => {
    render(<TryItPanel detail={detail({ setup: { ...doneSetup, status: "running" } })} />);
    expect(screen.getByText("Preparing…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Prepare it/ })).toBeNull();
  });

  it("shows the setup's place while it waits its turn, and Preparing… once it runs", () => {
    const { rerender } = render(<TryItPanel detail={detail({ setup: { ...doneSetup, status: "running" }, setupPlace: 1 })} />);
    expect(screen.getByText("Waits its turn · 1st")).toBeInTheDocument();
    expect(screen.queryByText("Preparing…")).toBeNull();
    rerender(<TryItPanel detail={detail({ setup: { ...doneSetup, status: "running" }, setupPlace: null })} />);
    expect(screen.getByText("Preparing…")).toBeInTheDocument();
    expect(screen.queryByText(/Waits its turn/)).toBeNull();
  });

  it("folds the folder, commands, address, tests and what's shared into Worktree when done, with Prepare it again", async () => {
    const setup = vi.spyOn(api, "setup").mockResolvedValue({ ok: true });
    const d = detail({ setup: doneSetup });
    const { unmount } = render(<TryItPanel detail={d} />);
    expect(screen.queryByText("npm test")).toBeNull();
    expect(screen.queryByText("the dev database")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Prepare it/ })).toBeNull();
    unmount();
    render(<WorktreeFold detail={d} />);
    const head = screen.getByRole("button", { name: /^Worktree/ });
    expect(head).toHaveAttribute("aria-expanded", "false");
    expect(head).toHaveTextContent("1 thing shared with your checkout");
    await userEvent.click(head);
    expect(screen.getByText("/r/.claude/worktrees/c1")).toBeInTheDocument();
    expect(screen.getByText("PORT=5300 npm run dev")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "http://localhost:5300" })).toHaveAttribute("href", "http://localhost:5300");
    expect(screen.getByText("npm test")).toBeInTheDocument();
    expect(screen.getByText(/Shared with your checkout/)).toBeInTheDocument();
    expect(screen.getByText("the dev database")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Prepare it" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Prepare it again" }));
    expect(setup).toHaveBeenCalledWith("c1");
  });
});

const proc = (over: Partial<AppProcess> = {}): AppProcess => ({
  what: "the app",
  port: 5300,
  url: "http://localhost:5300",
  state: "running",
  reason: null,
  output: [],
  ...over,
});

describe("TryItPanel the app", () => {
  it("shows Starting… with Stop, and no link", () => {
    render(<TryItPanel detail={detail({ setup: doneSetup, apps: [proc({ state: "starting" })] })} />);
    expect(screen.getByText("Starting…")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("http://localhost:5300")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("shows Running with an active link, Stop and Restart", () => {
    render(<TryItPanel detail={detail({ setup: doneSetup, apps: [proc()] })} />);
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "http://localhost:5300" })).toHaveAttribute("href", "http://localhost:5300");
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restart" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByText("PORT=5300 npm run dev")).toBeNull();
  });

  it("names the desktop's address on a paired phone, which can't open it, with no link", () => {
    render(
      <RemoteContext.Provider value={{ remote: true, mockupKey: null }}>
        <TryItPanel detail={detail({ setup: doneSetup, apps: [proc()] })} />
      </RemoteContext.Provider>,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("On your desktop, at localhost:5300")).toBeInTheDocument();
  });

  it("shows Stopped with the reason, the output, Start and Restart but no link", () => {
    render(
      <TryItPanel
        detail={detail({
          setup: doneSetup,
          apps: [proc({ state: "stopped", reason: "Exited with code 1", output: ["boom", "bang"] })],
        })}
       
      />,
    );
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("Exited with code 1")).toBeInTheDocument();
    expect(screen.getByText("Output")).toBeInTheDocument();
    expect(screen.getByText(/boom/)).toHaveTextContent("boom bang");
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.getByRole("button", { name: "Restart" })).toBeInTheDocument();
  });

  it("offers Start when setup is done and nothing is listed, and calls the API", async () => {
    const start = vi.spyOn(api, "appStart").mockResolvedValue({ ok: true });
    render(<TryItPanel detail={detail({ setup: doneSetup })} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(start).toHaveBeenCalledWith("c1");
  });

  it("Stop and Restart call the API", async () => {
    const stop = vi.spyOn(api, "appStop").mockResolvedValue({ ok: true });
    const restart = vi.spyOn(api, "appRestart").mockResolvedValue({ ok: true });
    render(<TryItPanel detail={detail({ setup: doneSetup, apps: [proc()] })} />);
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledWith("c1");
    await userEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(restart).toHaveBeenCalledWith("c1");
  });

  it("shows an API error in the error line", async () => {
    vi.spyOn(api, "appStart").mockRejectedValue(new Error("No port free"));
    render(<TryItPanel detail={detail({ setup: doneSetup })} />);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No port free");
  });

  it("has no app buttons before the setup is done", () => {
    render(<TryItPanel detail={detail()} />);
    for (const n of ["Start", "Stop", "Restart"]) expect(screen.queryByRole("button", { name: n })).toBeNull();
  });
});

describe("TryItPanel guide", () => {
  it("renders only the Outcome section", () => {
    render(<TryItPanel detail={detail()} />);
    expect(screen.getByText("You get a button")).toBeInTheDocument();
    expect(screen.queryByText("secret")).toBeNull();
  });

  it("says so when the spec has no Outcome section", () => {
    render(<TryItPanel detail={detail({ spec: null })} />);
    expect(screen.getByText("The spec has no Outcome section.")).toBeInTheDocument();
  });
});

describe("TryItPanel holds only the app and the test guide", () => {
  it("has no Send back, Accept, feedback box or earlier feedback", () => {
    const history = { plans: [], builds: [], checks: [], tryit: [{ kind: "feedback" as const, text: "first" }] };
    render(<TryItPanel detail={detail({ history, setup: doneSetup })} />);
    for (const name of ["Send back", "Accept", "Retry", "Back to Build", "Back to Spec", "Edit"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("Your earlier feedback")).toBeNull();
    expect(screen.getByRole("heading", { name: "The app" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Test guide" })).toBeInTheDocument();
  });
});

describe("TryItPanel run-once command", () => {
  const onceSetup: SetupReport = {
    ...doneSetup,
    start: [],
    shared: [],
    once: { what: "Install on the phone", command: "adb install app.apk", dir: "." },
  };
  const proc = (over: Partial<OnceProcess> = {}): OnceProcess => ({
    what: "Install on the phone",
    command: "adb install app.apk",
    state: "idle",
    reason: null,
    startedAt: null,
    endedAt: null,
    outOfDate: false,
    output: [],
    ...over,
  });
  const hhmm = (iso: string) => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const show = (once: OnceProcess | null) =>
    render(<TryItPanel detail={detail({ setup: onceSetup, once })} />);

  it("shows Waiting with no button", () => {
    show(proc({ state: "waiting" }));
    expect(screen.getByText("Install on the phone")).toBeInTheDocument();
    expect(screen.getByText("adb install app.apk")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByText("Runs once the servers are up.")).toBeInTheDocument();
    for (const n of ["Run", "Run again", "Stop"]) expect(screen.queryByRole("button", { name: n })).toBeNull();
  });

  it("shows Running with its start time and Stop, which calls the API", async () => {
    const stop = vi.spyOn(api, "appOnceStop").mockResolvedValue({ ok: true });
    show(proc({ state: "running", startedAt: "2026-12-01T14:02:10Z" }));
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText(`Running since ${hhmm("2026-12-01T14:02:10Z")}.`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledWith("c1");
  });

  it("shows Done with its time and duration, and Run again, which calls the API", async () => {
    const run = vi.spyOn(api, "appOnceRun").mockResolvedValue({ ok: true });
    show(proc({ state: "done", startedAt: "2026-12-01T14:02:00Z", endedAt: "2026-12-01T14:02:41Z" }));
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText(`Done at ${hhmm("2026-12-01T14:02:41Z")}. It finished in 41 s.`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(run).toHaveBeenCalledWith("c1");
  });

  it("words a run of a minute or more in minutes", () => {
    show(proc({ state: "done", startedAt: "2026-12-01T14:00:00Z", endedAt: "2026-12-01T14:03:20Z" }));
    expect(screen.getByText(/It finished in 3 min\.$/)).toBeInTheDocument();
  });

  it("shows Failed with its reason and the output opened", () => {
    show(proc({ state: "failed", reason: "It exited with 1.", output: ["no device"] }));
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("It exited with 1.")).toBeInTheDocument();
    expect(screen.getByText("Output").closest("details")).toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "Run again" })).toBeInTheDocument();
  });

  it("keeps the output closed when it didn't fail", () => {
    show(proc({ state: "done", startedAt: "2026-12-01T14:02:00Z", endedAt: "2026-12-01T14:02:05Z", output: ["ok"] }));
    expect(screen.getByText("Output").closest("details")).not.toHaveAttribute("open");
  });

  it("shows Stopped with its reason", () => {
    show(proc({ state: "stopped", reason: "You stopped it." }));
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(screen.getByText("You stopped it.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run again" })).toBeInTheDocument();
  });

  it("shows Not run with Run when there is no record", async () => {
    const run = vi.spyOn(api, "appOnceRun").mockResolvedValue({ ok: true });
    show(null);
    expect(screen.getByText("Not run")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(run).toHaveBeenCalledWith("c1");
  });

  it("shows why an idle run-once didn't run", () => {
    show(proc({ state: "idle", reason: "Didn't run: Sync server didn't start." }));
    expect(screen.getByText("Didn't run: Sync server didn't start.")).toBeInTheDocument();
  });

  it("says it's out of date, keeping the badge", () => {
    show(proc({ state: "done", outOfDate: true, startedAt: "2026-12-01T14:02:00Z", endedAt: "2026-12-01T14:02:41Z" }));
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(
      screen.getByText("Another card's command has run since. Run again before you test."),
    ).toBeInTheDocument();
  });

  it("shows an API error in the error line", async () => {
    vi.spyOn(api, "appOnceRun").mockRejectedValue(new Error("Not in Try it"));
    show(null);
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not in Try it");
  });

  it("lists servers first, then the run-once, with Start only for the servers", () => {
    render(<TryItPanel detail={detail({ setup: { ...onceSetup, start: doneSetup.start }, once: proc() })} />);
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run" })).toBeInTheDocument();
  });

  it("says there's nothing to run, with no app buttons and no Shared warning", () => {
    render(<TryItPanel detail={detail({ setup: { ...doneSetup, start: [], shared: [], once: null } })} />);
    expect(screen.getByText("Nothing to run: you try this card yourself.")).toBeInTheDocument();
    for (const n of ["Start", "Stop", "Restart", "Run"]) expect(screen.queryByRole("button", { name: n })).toBeNull();
    expect(screen.queryByText("Shared with your checkout")).toBeNull();
  });
});

describe("TryItPanel, test data", () => {
  it("sits between the app and the test guide, and says what the seeder made", () => {
    const seed = {
      state: "ready", lane: "check", reason: null, summary: "s", made: ["3 printers"], where: ".hive-data", rules: [],
      startedAt: null, endedAt: new Date().toISOString(), changed: [], laterVisit: false,
    };
    render(<TryItPanel detail={detail({ seed: seed as never })} />);
    const app = screen.getByRole("heading", { name: "The app" });
    const data = screen.getByRole("heading", { name: "Test data" });
    const guide = screen.getByRole("heading", { name: "Test guide" });
    expect(app.compareDocumentPosition(data) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(data.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText(/^Prepared before Check's tester/)).toBeInTheDocument();
    expect(screen.getByText("3 printers")).toBeInTheDocument();
  });

  it("says the app starts once the seeder is done, and offers no Start meanwhile", () => {
    const seed = { state: "running", lane: "tryit", reason: null, summary: null, made: [], where: null, rules: [], startedAt: null, endedAt: null, changed: [], laterVisit: false };
    render(<TryItPanel detail={detail({ seed: seed as never, setup: doneSetup, apps: [{ what: "Web", state: "stopped", url: null, reason: null, output: [] }] as never })} />);
    expect(screen.getByText("Starts once the seeder is done.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("lists what the tester changed in a shared place beside the setup's own", async () => {
    const check = { round: 1, summary: "s", bugs: [], tester: { outcome: "checked", reason: "", summary: "", bullets: [], mockup: null, app: [], issues: [], shared: [{ what: "A server row", undone: true }] } };
    render(<WorktreeFold detail={detail({ setup: doneSetup, check: check as never })} />);
    await userEvent.click(screen.getByRole("button", { name: /^Worktree/ }));
    expect(screen.getByText("the dev database")).toBeInTheDocument();
    expect(screen.getByText("A server row · undone")).toBeInTheDocument();
  });
});

describe("TryItPanel, the result", () => {
  const result = {
    what: "The review page, round three.",
    goesTo: "Artifact · https://claude.ai/artifact/Qm3x7Rk2vB",
    steps: [
      {
        key: "Publish the draft", name: "Publish the draft", when: "yes" as const, readBack: "the banner says round two is closed",
        run: { state: null, prepared: "drafts/review.html", ran: null, link: null, found: [], readBy: null, reason: null, at: "2026-12-09T10:00:00Z", base: null },
        owed: true,
      },
    ],
    outputs: [{ path: "drafts/review.html", step: "Publish the draft", size: 2048, markdown: null }],
    landed: false,
  };

  it("shows The result for a card with no app: the draft's link and the Waits for your yes pill", () => {
    render(<TryItPanel detail={detail({ setup: { ...doneSetup, start: [] }, result })} />);
    expect(screen.getByRole("heading", { name: "The result" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing to run: you try this card yourself.")).toBeNull();
    expect(screen.getByText("The review page, round three.")).toBeInTheDocument();
    const draft = screen.getByRole("link", { name: /Open the draft/ });
    expect(draft).toHaveAttribute("href", "/api/cards/c1/result/drafts/review.html");
    expect(draft).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Waits for your yes")).toHaveAttribute("data-tone", "needs-you");
  });

  it("renders a .md output inline and says a step that ran isn't read back when Check is left out", () => {
    render(
      <TryItPanel
        detail={detail({
          setup: { ...doneSetup, start: [] },
          result: {
            ...result,
            outputs: [{ path: "drafts/msg.md", step: null, size: 12, markdown: "Hello **team**" }],
            steps: [
              { ...result.steps[0]!, when: "build", run: { ...result.steps[0]!.run!, state: "ran" }, owed: false },
            ],
          },
        })}
      />,
    );
    expect(screen.getByText("team")).toBeInTheDocument();
    expect(screen.getByText("Ran in Build")).toBeInTheDocument();
    expect(screen.getByText("Not read back: Check is left out.")).toBeInTheDocument();
  });

  // The spec keeper's fix (2026-12-09): a step that failed before its read-back never happened.
  it("says Didn't run for a step that failed before its read-back, and Read-back failed for one the verifier didn't find", () => {
    const failed = (ran: string | null, reason: string) => detail({
      setup: { ...doneSetup, start: [] },
      result: { ...result, steps: [{ ...result.steps[0]!, run: { ...result.steps[0]!.run!, state: "failed" as const, ran, reason } }] },
    });
    const { unmount } = render(<TryItPanel detail={failed(null, "it was stopped.")} />);
    expect(screen.getByText("Didn't run")).toHaveAttribute("data-tone", "stopped");
    expect(screen.queryByText("Read-back failed")).toBeNull();
    unmount();
    render(<TryItPanel detail={failed("Published.", "The page still shows round two.")} />);
    expect(screen.getByText("Read-back failed")).toHaveAttribute("data-tone", "stopped");
    expect(screen.queryByText("Didn't run")).toBeNull();
  });
});
