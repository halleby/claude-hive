// The phone app reopens its event stream on a return and on a tap
// (docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md, When the phone app reopens its stream).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { pauseStream, reopenStream } from "../api/events";
import { startPhoneApp, stopPhoneApp } from "./phoneApp";

vi.mock("../api/events", () => ({
  pauseStream: vi.fn(),
  reopenStream: vi.fn(),
}));

type MessageHandler = (event: MessageEvent) => void;

interface FakeWorker {
  register: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
}

function installWorker(): FakeWorker {
  const worker: FakeWorker = {
    register: vi.fn(async () => ({})),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true });
  return worker;
}

/** The handler startPhoneApp gave the worker for its messages. */
function messageHandler(worker: FakeWorker): MessageHandler {
  const call = worker.addEventListener.mock.calls.find(([type]) => type === "message");
  if (!call) throw new Error("no message listener");
  return call[1] as MessageHandler;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

const pause = vi.mocked(pauseStream);
const reopen = vi.mocked(reopenStream);

beforeEach(() => {
  vi.spyOn(api, "patchPhone").mockResolvedValue({} as never);
  pause.mockClear();
  reopen.mockClear();
});

afterEach(() => {
  stopPhoneApp();
  vi.restoreAllMocks();
  document.head.innerHTML = "";
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(document, "visibilityState");
});

describe("the phone app's stream", () => {
  it("pauses the stream when the app is hidden", () => {
    installWorker();
    startPhoneApp(vi.fn());
    setVisibility("hidden");
    expect(pause).toHaveBeenCalledTimes(1);
    expect(reopen).not.toHaveBeenCalled();
  });

  it("reopens the stream when the app is visible again", () => {
    installWorker();
    startPhoneApp(vi.fn());
    setVisibility("hidden");
    setVisibility("visible");
    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it("reopens on visible even when no hidden event came first", () => {
    installWorker();
    startPhoneApp(vi.fn());
    setVisibility("visible");
    expect(reopen).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });

  it("navigates on a worker { open } message, and then reopens", () => {
    const worker = installWorker();
    const order: string[] = [];
    const navigate = vi.fn((path: string) => order.push(`navigate ${path}`));
    reopen.mockImplementation(() => void order.push("reopen"));
    startPhoneApp(navigate);
    messageHandler(worker)(new MessageEvent("message", { data: { open: "/cards/c1" } }));
    expect(order).toEqual(["navigate /cards/c1", "reopen"]);
  });

  it("does neither for a message it ignores", () => {
    const worker = installWorker();
    const navigate = vi.fn();
    startPhoneApp(navigate);
    const handler = messageHandler(worker);
    handler(new MessageEvent("message", { data: { open: "https://elsewhere.example/" } }));
    handler(new MessageEvent("message", { data: { open: 3 } }));
    handler(new MessageEvent("message", { data: null }));
    handler(new MessageEvent("message", { data: { other: "/cards/c1" } }));
    expect(navigate).not.toHaveBeenCalled();
    expect(reopen).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  it("does nothing after stopPhoneApp", () => {
    const worker = installWorker();
    startPhoneApp(vi.fn());
    stopPhoneApp();
    setVisibility("hidden");
    setVisibility("visible");
    expect(worker.removeEventListener).toHaveBeenCalledWith("message", messageHandler(worker));
    expect(pause).not.toHaveBeenCalled();
    expect(reopen).not.toHaveBeenCalled();
  });

  it("does nothing when the app was never started", () => {
    installWorker();
    setVisibility("hidden");
    setVisibility("visible");
    expect(pause).not.toHaveBeenCalled();
    expect(reopen).not.toHaveBeenCalled();
  });
});
