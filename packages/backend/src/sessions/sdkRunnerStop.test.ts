// A stop the session never answers can't end the hive: the runner logs it and resolves
// (docs/changelog/2026-12-23-stop-never-ends-the-hive.md). Driven through a mocked query(), never the real Claude API.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { SdkRunner } from "./sdkRunner";
import type { TurnHandlers, TurnRequest } from "./types";

const script = vi.hoisted(() => ({
  messages: [] as unknown[],
  // What the SDK's interrupt does; a test sets it, and the default resolves.
  interrupt: (async () => {}) as () => Promise<void>,
  // A promise the generator waits on before it yields, so a test holds the turn open; null runs straight through.
  gate: null as Promise<void> | null,
  // Called when the generator starts, which is after the runner has set its current query.
  started: (() => {}) as () => void,
}));

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: vi.fn(() => {
    const { messages, gate, started } = script;
    const generator = (async function* () {
      started();
      if (gate) await gate;
      for (const m of messages) yield m;
    })();
    return Object.assign(generator, { interrupt: vi.fn(() => script.interrupt()) });
  }),
  getSessionMessages: vi.fn(async () => []),
  createSdkMcpServer: vi.fn(),
  tool: vi.fn(),
}));

const resultMessage = {
  type: "result", subtype: "success", is_error: false, result: "", session_id: "s", uuid: "u",
} as unknown as SDKMessage;

describe("SdkRunner stop", () => {
  const request: TurnRequest = {
    sessionId: "s", resume: false, cwd: "/work", message: "hi",
    role: { name: "setup", model: "sonnet", kind: "work", instructions: "Set up." },
  };
  const handlers: TurnHandlers = {
    onTextDelta: () => {}, onTextBlock: () => {}, onActivity: () => {}, onChecklist: () => {}, onSessionCreated: () => {},
    onMessage: () => {}, canUseTool: async (_name, input) => ({ behavior: "allow", updatedInput: input }),
  };
  const noAnswer = "Stopping session s got no answer: ";
  let log: Mock<(line: string) => void>;
  let release: () => void;
  let started: Promise<void>;
  let rejectStop: (reason: unknown) => void;

  // Holds the generator open until `release`, and the SDK's interrupt until `rejectStop`.
  const hold = () => {
    started = new Promise<void>((resolve) => { script.started = resolve; });
    script.gate = new Promise<void>((resolve) => { release = resolve; });
    script.interrupt = () => new Promise<void>((_, reject) => { rejectStop = reject; });
  };

  beforeEach(() => {
    log = vi.fn<(line: string) => void>();
    script.messages = [resultMessage];
  });
  afterEach(() => {
    script.interrupt = async () => {};
    script.gate = null;
    script.started = () => {};
  });

  it("logs a stop that is rejected after the turn ended by itself, and nothing escapes", async () => {
    hold();
    const turn = new SdkRunner(log).start(request, handlers);
    await started;
    const stopped = turn.interrupt();
    release();
    expect(await turn.done).toMatchObject({ kind: "ok", interrupted: true });
    rejectStop(new Error("Query closed before response received"));
    await expect(stopped).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(`${noAnswer}Query closed before response received`);
  });

  it("resolves a stop whose session closes before it answers, and the turn reads interrupted", async () => {
    hold();
    const turn = new SdkRunner(log).start(request, handlers);
    await started;
    const stopped = turn.interrupt();
    rejectStop(new Error("Query closed before response received"));
    await expect(stopped).resolves.toBeUndefined();
    release();
    expect(await turn.done).toMatchObject({ kind: "ok", interrupted: true });
  });

  it("logs a stop asked before the query exists", async () => {
    script.interrupt = async () => { throw new Error("Query closed before response received"); };
    const turn = new SdkRunner(log).start(request, handlers);
    await expect(turn.interrupt()).resolves.toBeUndefined();
    expect(await turn.done).toMatchObject({ kind: "ok", interrupted: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(`${noAnswer}Query closed before response received`);
  });

  it("logs a rejection that isn't an Error as its text", async () => {
    hold();
    const turn = new SdkRunner(log).start(request, handlers);
    await started;
    const stopped = turn.interrupt();
    rejectStop("socket closed");
    await stopped;
    release();
    await turn.done;
    expect(log).toHaveBeenCalledWith(`${noAnswer}socket closed`);
  });

  it("logs nothing for a stop the SDK answers", async () => {
    hold();
    script.interrupt = async () => {};
    const turn = new SdkRunner(log).start(request, handlers);
    await started;
    await turn.interrupt();
    release();
    expect(await turn.done).toMatchObject({ kind: "ok", interrupted: true });
    expect(log).not.toHaveBeenCalled();
  });
});
