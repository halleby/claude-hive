// kill(): the runner ends a turn's Claude Code process through the SDK's abortController, for the restart's hand-over
// (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, Stopping and handing over). A mocked query():
// the tests never call the real Claude API.
import { describe, expect, it, vi } from "vitest";
import { SdkRunner } from "./sdkRunner";
import type { TurnHandlers, TurnRequest } from "./types";

const seen = vi.hoisted(() => ({ signal: null as AbortSignal | null, interrupted: false }));

vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: vi.fn(({ options }: { options: { abortController?: AbortController } }) => {
    const signal = options.abortController!.signal;
    seen.signal = signal;
    const generator = (async function* () {
      yield {
        type: "assistant", parent_tool_use_id: null, uuid: "u", session_id: "s",
        message: { role: "assistant", content: [{ type: "text", text: "Working on it." }] },
      };
      // A turn that runs until something ends it: the abort makes the SDK's iterator throw.
      await new Promise((_, reject) => {
        if (signal.aborted) reject(new Error("aborted"));
        signal.addEventListener("abort", () => reject(new Error("Claude Code process aborted by user")), { once: true });
      });
    })();
    return Object.assign(generator, { interrupt: vi.fn(async () => { seen.interrupted = true; }) });
  }),
  getSessionMessages: vi.fn(async () => []),
  createSdkMcpServer: vi.fn(),
  tool: vi.fn(),
}));

describe("SdkRunner kill()", () => {
  it("aborts the query through its abortController, and nothing more reaches the handlers", async () => {
    const request: TurnRequest = {
      sessionId: "s", resume: false, cwd: "/work", message: "hi",
      role: { name: "developer", model: "opus", kind: "work", instructions: "Build it." },
    };
    const blocks: string[] = [];
    const activity: (string | null)[] = [];
    const handlers: TurnHandlers = {
      onTextDelta: () => {}, onTextBlock: (t) => blocks.push(t), onActivity: (t) => activity.push(t), onChecklist: () => {},
      onSessionCreated: () => {}, onMessage: () => {}, canUseTool: async (_n, input) => ({ behavior: "allow", updatedInput: input }),
    };
    const turn = new SdkRunner().start(request, handlers);
    await vi.waitFor(() => expect(blocks).toEqual(["Working on it."]));
    expect(seen.signal?.aborted).toBe(false);
    turn.kill();
    expect(seen.signal?.aborted).toBe(true);
    await expect(turn.done).resolves.toMatchObject({ kind: "ok", interrupted: true });
    // Not interrupt(): that would end the turn cleanly and run its end.
    expect(seen.interrupted).toBe(false);
    expect(activity).toEqual([]);
  });
});
