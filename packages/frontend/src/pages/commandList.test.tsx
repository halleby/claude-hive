import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMMAND_WITHOUT_IMAGES, laneActions, type CardDetail, type ClaudeCommand, type ForYouItem, type LaneActionState, type PendingItem, type ProjectChatDetail,
} from "@hive/shared";
import { api } from "../api/client";
import { cardDetail } from "../components/cardFixtures";
import { forgetSent } from "../components/escToStop";
import { ForYouEntry } from "../components/ForYouEntry";
import { hiveCommandsOf, listQuestion } from "../components/hiveCommands";
import { drop, picture, stubImages } from "../components/imageTestUtils";
import { ProjectChatPane } from "../components/ProjectChatPane";
import { PHONE_QUERY, STACKED_QUERY } from "../components/phone";
import { LaneView } from "./Card";

const context: ClaudeCommand = { name: "context", description: "Show context usage", argumentHint: "", aliases: [], builtin: true };
const question: PendingItem = {
  id: "q1",
  kind: "question",
  questions: [{ question: "Which one?", header: "Pick", multiSelect: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] }],
};
const brief = {
  title: "Font", problem: "Too small.", whoItsFor: "Users.", whatDoneLooksLike: ["a"], outOfScope: [], openPoints: [],
} as unknown as CardDetail["brief"];
const setup: CardDetail["setup"] = {
  status: "done", reason: null, copied: [], leftOut: [], installed: "", start: [], test: "npm test", shared: [], notes: "",
};

function show(over: Partial<CardDetail>) {
  const onMoved = vi.fn();
  render(
    <MemoryRouter>
      <LaneView live={{ detail: cardDetail({ branch: "hive/c1", ...over }), streaming: "", activity: null, activityWait: false }} onMoved={onMoved} />
    </MemoryRouter>,
  );
  return onMoved;
}
const reply = () => screen.getByLabelText("Your reply");
const list = () => screen.queryByRole("listbox", { name: "Commands" });
const row = (name: string) => screen.findByRole("option", { name: new RegExp(`^/${name}`) });
const rowNames = () => screen.getAllByRole("option").map((r) => /^\/[\w:-]+?(?=<|Hive|Yours|Claude Code)/.exec(r.textContent ?? "")?.[0]);
let commands: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  commands = vi.spyOn(api, "commands").mockResolvedValue({ commands: [context] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  forgetSent();
});

describe("the / list on the card page", () => {
  it("lists the lane bar's actions, then Claude Code's commands of the card's worktree, in a talk lane", async () => {
    show({ lane: "refine", brief });
    await userEvent.type(reply(), "/");
    await row("context");
    expect(commands).toHaveBeenCalledWith({ cardId: "c1" });
    expect(rowNames()).toEqual(["/hive:good", "/hive:skip-mockup", "/hive:pause", "/hive:list", "/hive:read", "/context"]);
  });

  it("presses the bar's action: the word goes, nothing is sent, and the page reloads the card", async () => {
    const pause = vi.spyOn(api, "pause").mockResolvedValue({} as never);
    const send = vi.spyOn(api, "sendMessage");
    const onMoved = show({ lane: "refine", brief });
    await userEvent.type(reply(), "/pau");
    await row("hive:pause");
    await userEvent.keyboard("{Enter}");
    expect(pause).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(onMoved).toHaveBeenCalled());
    expect(reply()).toHaveValue("");
    expect(send).not.toHaveBeenCalled();
  });

  it("asks in the bar where the button asks, and the row takes the focus, so a second Enter does nothing", async () => {
    const good = vi.spyOn(api, "good").mockResolvedValue({} as never);
    show({ lane: "refine", brief, turnStatus: { status: "waiting", waitingFor: "per printer or all" } });
    await userEvent.type(reply(), "/goo");
    await row("hive:good");
    await userEvent.keyboard("{Enter}");
    const asks = await screen.findByRole("group", { name: /^Confirm Good/ });
    expect(asks).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(good).not.toHaveBeenCalled();
    await userEvent.click(within(asks).getByRole("button", { name: /^Good/ }));
    expect(good).toHaveBeenCalledTimes(1);
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("gives the cursor back to the box when you cancel what the list asked", async () => {
    show({ lane: "refine", brief, turnStatus: { status: "waiting", waitingFor: "per printer or all" } });
    for (const leave of [() => userEvent.keyboard("{Escape}"), () => userEvent.click(screen.getByRole("button", { name: "Cancel" }))]) {
      await userEvent.clear(reply());
      await userEvent.type(reply(), "/goo");
      await row("hive:good");
      await userEvent.keyboard("{Enter}");
      expect(await screen.findByRole("group", { name: /^Confirm Good/ })).toHaveFocus();
      await leave();
      expect(screen.queryByRole("group", { name: /^Confirm Good/ })).toBeNull();
      expect(reply()).toHaveFocus();
    }
  });

  it("greys the hive's entries while a press is on its way, as the bar's buttons are", async () => {
    let done = () => {};
    const pause = vi.spyOn(api, "pause").mockReturnValue(new Promise((resolve) => (done = () => resolve({} as never))));
    show({ lane: "refine", brief });
    await userEvent.type(reply(), "/pau");
    await row("hive:pause");
    await userEvent.keyboard("{Enter}");
    await userEvent.clear(reply());
    await userEvent.type(reply(), "/pau");
    expect(await row("hive:pause")).toHaveAttribute("aria-disabled", "true");
    expect(await row("hive:pause")).toHaveTextContent("Your last press is still on its way.");
    await userEvent.keyboard("{Enter}");
    expect(reply()).toHaveValue("/pau");
    expect(pause).toHaveBeenCalledTimes(1);
    done();
    await waitFor(async () => expect(await row("hive:pause")).not.toHaveAttribute("aria-disabled"));
  });

  it("takes the focus out of the box on a phone, where the pinned bar hides while you type", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({
      media, matches: media === PHONE_QUERY || media === STACKED_QUERY, addEventListener: () => {}, removeEventListener: () => {},
    }));
    vi.spyOn(api, "accept").mockResolvedValue({} as never);
    show({ lane: "tryit", setup });
    await userEvent.type(screen.getByLabelText("What you found"), "/accept");
    await screen.findAllByRole("option");
    await userEvent.keyboard("{Enter}");
    expect(api.accept).toHaveBeenCalledWith("c1");
    expect(screen.getByLabelText("What you found")).not.toHaveFocus();
  });

  it("shows a greyed action's reason, and picks nothing", async () => {
    const good = vi.spyOn(api, "good");
    show({ lane: "refine", brief: null });
    await userEvent.type(reply(), "/goo");
    const greyed = await row("hive:good");
    expect(greyed).toHaveAttribute("aria-disabled", "true");
    expect(greyed).toHaveTextContent("Good needs a brief");
    await userEvent.keyboard("{Enter}");
    expect(good).not.toHaveBeenCalled();
    expect(reply()).toHaveValue("/goo");
  });

  it("offers no more than the bar does in Spec before the spec is written", async () => {
    show({ lane: "spec", spec: null });
    await userEvent.type(reply(), "/hive");
    await row("hive:pause");
    // Once letters are typed, the closest name comes first.
    expect(rowNames()).toEqual(["/hive:list", "/hive:read", "/hive:pause", "/hive:back-to-refine"]);
  });

  it("leaves Claude Code's commands out while an amendment signs off by itself", async () => {
    show({ lane: "spec", spec: null, amendment: { n: 1, words: "x", signedOff: null, takenOver: false } as unknown as CardDetail["amendment"] });
    await userEvent.type(reply(), "/");
    await row("hive:pause");
    expect(commands).not.toHaveBeenCalled();
  });

  it("greys Send for a command with an image, and says why", async () => {
    stubImages();
    const send = vi.spyOn(api, "sendMessage").mockResolvedValue(undefined as never);
    show({ lane: "refine" });
    await userEvent.type(reply(), "/context now");
    drop(reply(), [picture()]);
    expect(await screen.findByText(COMMAND_WITHOUT_IMAGES)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await userEvent.type(reply(), "{Enter}");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("the / list in Try it", () => {
  const box = () => screen.getByLabelText("What you found");

  it("always asks before Accept & land on main, and a half-typed word doesn't grey it", async () => {
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    show({ lane: "tryit", title: "Font size", setup });
    await userEvent.type(box(), "/acc");
    await screen.findAllByRole("option");
    expect(commands).not.toHaveBeenCalled();
    expect(rowNames()).toEqual(["/hive:accept", "/hive:accept-and-land"]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    const asks = await screen.findByRole("group", { name: "Confirm Accept & land on main" });
    expect(asks).toHaveTextContent("Accept “Font size” and land it on main?");
    expect(accept).not.toHaveBeenCalled();
    await userEvent.click(within(asks).getByRole("button", { name: "Accept & land on main" }));
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it("leaves the bar's own button as it was: one press, with no question", async () => {
    const accept = vi.spyOn(api, "accept").mockResolvedValue({} as never);
    show({ lane: "tryit", title: "Font size", setup });
    await userEvent.type(box(), "/accept-and");
    await screen.findAllByRole("option");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(within(await screen.findByRole("group", { name: "Confirm Accept & land on main" })).getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Accept & land on main" }));
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it("keeps Accept & land on main greyed while there is real feedback beside the word", async () => {
    show({ lane: "tryit", setup });
    await userEvent.type(box(), "It crashes /acc");
    const land = await row("hive:accept-and-land");
    expect(land).toHaveAttribute("aria-disabled", "true");
    expect(land).toHaveTextContent("Send your feedback, or clear it first.");
  });
});

describe("the / list in the talk box", () => {
  const talking = { ...question, talking: true } as PendingItem;

  it("keeps a command the server refuses in the box, with the refusal's words", async () => {
    vi.spyOn(api, "answer").mockRejectedValue(new Error("The developer can't run a command now."));
    show({ lane: "build", pending: talking });
    await userEvent.type(screen.getByLabelText("Your message"), "/context{Enter}");
    expect(await screen.findByText("The developer can't run a command now.")).toBeInTheDocument();
    expect(screen.getByLabelText("Your message")).toHaveValue("/context");
  });

  it("lists the hive's entries alone in a lane whose session must report", async () => {
    show({ lane: "build", pending: talking });
    await userEvent.type(screen.getByLabelText("Your message"), "/");
    expect(await row("hive:pause")).not.toHaveAttribute("aria-disabled");
    expect(commands).not.toHaveBeenCalled();
  });

  it("works on Home, through the entry's own press", async () => {
    let done = () => {};
    const pause = vi.spyOn(api, "pause").mockReturnValue(new Promise((resolve) => (done = () => resolve({} as never))));
    const actions = laneActions({
      lane: "build", turnRunning: false, pending: true, lastChat: null, spec: null, landing: false, shipPlan: null, hasFeedback: false,
    }).filter((action) => action.id === "pause");
    const item: ForYouItem = {
      card: { id: "c1", projectId: "p", title: "Seed it", lane: "build", state: "needs-you", moveError: null, queuePlace: null, waiting: null, turnStatus: null, waitsFor: [] },
      projectName: "flux", projectColor: "amber", projectIcon: "anchor", since: "2026-11-27T10:00:00Z", kind: "question", text: "Which one?",
      pending: talking, actions, app: null, once: null, mockup: null, whatYouGet: null, idea: null,
    };
    render(
      <MemoryRouter>
        <ForYouEntry open onOpenChange={() => {}} item={item} nowMs={Date.parse("2026-11-27T11:00:00Z")} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText("Your message"), "/");
    await row("hive:pause");
    expect(rowNames()).toEqual(["/hive:pause", "/hive:list", "/hive:read"]);
    expect(commands).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(pause).toHaveBeenCalledWith("c1");
    // While it's on its way, a second pick sends nothing.
    await userEvent.clear(screen.getByLabelText("Your message"));
    await userEvent.type(screen.getByLabelText("Your message"), "/pau");
    expect(await row("hive:pause")).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Enter}");
    expect(pause).toHaveBeenCalledTimes(1);
    done();
    await waitFor(async () => expect(await row("hive:pause")).not.toHaveAttribute("aria-disabled", "true"));
  });
});

describe("the / list in a project chat", () => {
  const chat = (over: Partial<ProjectChatDetail> = {}) =>
    ({
      id: "ch1", projectId: "p1", projectName: "flux", title: "x", state: "idle", turnRunning: false, pending: null, draft: null,
      chat: [
        { id: "m1", kind: "message", from: "you", text: "Hi", at: "2026-11-27T10:00:00Z" },
        { id: "m2", kind: "message", from: "project-chat", text: "Hello", at: "2026-11-27T10:00:01Z" },
      ],
      ...over,
    }) as unknown as ProjectChatDetail;
  const open = (detail: ProjectChatDetail | null) =>
    render(
      <MemoryRouter>
        <ProjectChatPane
          projectId="p1" projectName="flux" chatId={detail?.id} live={detail && { detail, streaming: "", activity: null }}
          onCreated={() => {}} onChanged={() => {}}
        />
      </MemoryRouter>,
    );

  it("makes the chat an idea or phases, and lists the checkout's commands", async () => {
    const draft = vi.spyOn(api, "draftIdea").mockResolvedValue(undefined as never);
    open(chat());
    await userEvent.type(screen.getByLabelText("Your message"), "/");
    await row("context");
    expect(commands).toHaveBeenCalledWith({ projectId: "p1" });
    expect(rowNames()).toEqual(["/hive:idea", "/hive:phases", "/hive:list", "/hive:read", "/context"]);
    expect(screen.getByText(/Commands for flux$/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your message"), "pha");
    await userEvent.keyboard("{Enter}");
    expect(draft).toHaveBeenCalledWith("ch1", "phases");
  });

  it("greys both in a new chat, and leaves the two reading words open", async () => {
    open(null);
    await userEvent.type(screen.getByLabelText("Your message"), "/hive");
    const greyed = (await screen.findAllByRole("option")).map((option) => option.getAttribute("aria-disabled") === "true");
    expect(rowNames()).toEqual(["/hive:idea", "/hive:list", "/hive:read", "/hive:phases"]);
    expect(greyed).toEqual([true, false, false, true]);
    expect(list()).not.toBeNull();
  });
});

describe("hiveCommandsOf and listQuestion", () => {
  const action = (id: LaneActionState["id"]): LaneActionState => ({ id, label: id, primary: false, enabled: true, reason: null });

  it("leaves out the actions with no name", () => {
    const names = hiveCommandsOf(["stop", "send-back", "start", "park", "narrow", "drop", "retry"].map((id) => action(id as LaneActionState["id"])), () => {});
    expect(names.map((c) => c.name)).toEqual(["hive:retry"]);
  });

  it("asks before what nothing undoes, and before nothing else", () => {
    const card = {
      title: "Font size",
      owed: { name: "Publish it", when: "tryit", state: null } as unknown as CardDetail["owed"],
      result: { goesTo: "https://example.com/x" } as unknown as CardDetail["result"],
    };
    expect(listQuestion("run-step", card)).toBe("Run “Publish it”? It goes to example.com/x, and nothing undoes it.");
    expect(listQuestion("land", card)).toBe("Land “Font size” on main?");
    expect(listQuestion("discard-and-land", card)).toContain("Discard the uncommitted work");
    expect(listQuestion("accept", card)).toBeNull();
    expect(listQuestion("good", card)).toBeNull();
  });
});
