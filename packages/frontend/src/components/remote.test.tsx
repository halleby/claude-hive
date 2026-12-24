import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PairStatus } from "@hive/shared";

const streamOpen = new Set<() => void>();
const streamError = new Set<() => void>();
vi.mock("../api/events", () => ({
  onStreamOpen: (l: () => void) => {
    streamOpen.add(l);
    return () => void streamOpen.delete(l);
  },
  onStreamError: (l: () => void) => {
    streamError.add(l);
    return () => void streamError.delete(l);
  },
}));

const startPhoneApp = vi.fn();
vi.mock("./phoneApp", () => ({ startPhoneApp: (...args: unknown[]) => startPhoneApp(...args) }));

import * as client from "../api/client";
import { api } from "../api/client";
import { RemoteGate, isLoopbackHost, useRemote } from "./remote";

const PHONE = "100.74.12.9";
const paired: PairStatus = { remote: true, paired: true, signedOut: false, mockupKey: "key1" };
const unpaired: PairStatus = { remote: true, paired: false, signedOut: false };
const USED = "This pairing link has been used, or it's more than 10 minutes old.";

function App() {
  const r = useRemote();
  return (
    <p>
      app remote={String(r.remote)} key={String(r.mockupKey)}
    </p>
  );
}

/** A phone reaches the hive over https; plain http on its address only shows how to trust the hive. */
function show(path = "/", hostname = PHONE, strict = false, protocol = "https:") {
  const tree = (
    <MemoryRouter initialEntries={[path]}>
      <RemoteGate hostname={hostname} protocol={protocol}>
        <App />
      </RemoteGate>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

beforeEach(() => {
  streamOpen.clear();
  streamError.clear();
  startPhoneApp.mockClear();
});
afterEach(() => {
  cleanup();
  client.setMockupKey(null);
  vi.restoreAllMocks();
});

describe("isLoopbackHost", () => {
  it("knows the desktop's names", () => {
    for (const h of ["localhost", "127.0.0.1", "[::1]"]) expect(isLoopbackHost(h)).toBe(true);
    expect(isLoopbackHost(PHONE)).toBe(false);
  });
});

describe("RemoteGate", () => {
  it("on localhost renders the app at once and reads nothing", () => {
    const status = vi.spyOn(api, "pairStatus");
    show("/", "localhost");
    expect(screen.getByText("app remote=false key=null")).toBeTruthy();
    expect(status).not.toHaveBeenCalled();
  });

  it("on localhost over plain http renders the app too, as the desktop always has", () => {
    const status = vi.spyOn(api, "pairStatus");
    show("/", "127.0.0.1", false, "http:");
    expect(screen.getByText("app remote=false key=null")).toBeTruthy();
    expect(status).not.toHaveBeenCalled();
  });

  it("off loopback over plain http shows only the Trust page, asks nothing, and links on to the same path over https", () => {
    const status = vi.spyOn(api, "pairStatus");
    const pair = vi.spyOn(api, "pair");
    show("/pair/abc", PHONE, false, "http:");
    expect(screen.getByRole("heading", { name: "Trust the hive on this phone" })).toBeTruthy();
    expect(screen.queryByText(/app remote=/)).toBeNull();
    expect(screen.getByRole("link", { name: "Download the certificate" }).getAttribute("href")).toBe("/hive-ca.crt");
    expect(screen.getByRole("link", { name: "Open the hive" }).getAttribute("href")).toBe(
      `https://${window.location.host}/pair/abc`,
    );
    expect(status).not.toHaveBeenCalled();
    expect(pair).not.toHaveBeenCalled();
  });

  it("paired: renders the app with remote true and the key, and sets the mockup key", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue(paired);
    const setKey = vi.spyOn(client, "setMockupKey");
    show();
    expect(await screen.findByText("app remote=true key=key1")).toBeTruthy();
    expect(setKey).toHaveBeenCalledWith("key1");
  });

  it("not paired: shows the Pair page, at any path", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue(unpaired);
    show("/board");
    expect(await screen.findByRole("heading", { name: "Pair this phone" })).toBeTruthy();
    expect(screen.queryByText(/app remote/)).toBeNull();
  });

  it("signed out: says so", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue({ ...unpaired, signedOut: true });
    show();
    expect(await screen.findByText("This phone was signed out on your desktop.")).toBeTruthy();
  });

  it("not used for 90 days: says so", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue({ ...unpaired, expired: true });
    show();
    expect(await screen.findByText("This phone wasn't used for 90 days, so the hive signed it out.")).toBeTruthy();
  });

  it("at /pair/<code> posts the code once, even under StrictMode, and offers Go to Home", async () => {
    const status = vi.spyOn(api, "pairStatus").mockResolvedValue(unpaired);
    const pair = vi.spyOn(api, "pair").mockResolvedValue({ paired: true, mockupKey: "key2" });
    show("/pair/Hq7mK2xR9pLw", PHONE, true);
    expect(await screen.findByRole("heading", { name: "This phone is paired" })).toBeTruthy();
    expect(pair).toHaveBeenCalledTimes(1);
    expect(pair).toHaveBeenCalledWith({ code: "Hq7mK2xR9pLw" });
    status.mockResolvedValue({ ...paired, mockupKey: "key2" });
    await userEvent.click(screen.getByRole("button", { name: "Go to Home" }));
    expect(await screen.findByText("app remote=true key=key2")).toBeTruthy();
  });

  it("a used code shows its error above the passphrase field", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue(unpaired);
    vi.spyOn(api, "pair").mockRejectedValue(new Error(USED));
    show("/pair/old");
    const error = await screen.findByText(USED);
    expect(error.compareDocumentPosition(screen.getByLabelText("Passphrase")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a failed first read shows only the can't-reach line", async () => {
    vi.spyOn(api, "pairStatus").mockRejectedValue(new Error("down"));
    show();
    expect(
      await screen.findByText("Can't reach the hive. Check that Meshnet is on, on this phone and on your desktop."),
    ).toBeTruthy();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("a read that fails later leaves the app on screen", async () => {
    const status = vi.spyOn(api, "pairStatus").mockResolvedValue(paired);
    show();
    await screen.findByText("app remote=true key=key1");
    // The gate subscribes to stream errors once the app is shown: wait for it, or the error below reaches nobody.
    await waitFor(() => expect(streamError.size).toBeGreaterThan(0));
    status.mockRejectedValue(new Error("down"));
    await act(async () => {
      for (const l of streamError) l();
    });
    await waitFor(() => expect(status).toHaveBeenCalledTimes(2));
    expect(screen.getByText("app remote=true key=key1")).toBeTruthy();
  });

  it("a 401 with paired: false re-reads and shows Pair", async () => {
    const status = vi.spyOn(api, "pairStatus").mockResolvedValue(paired);
    let notPaired: (() => void) | undefined;
    vi.spyOn(client, "onNotPaired").mockImplementation((l) => {
      notPaired = l;
      return () => {};
    });
    show();
    await screen.findByText("app remote=true key=key1");
    status.mockResolvedValue({ ...unpaired, signedOut: true });
    await act(async () => notPaired!());
    expect(await screen.findByText("This phone was signed out on your desktop.")).toBeTruthy();
    expect(screen.queryByText(/app remote/)).toBeNull();
  });

  it("subscribes to the stream only while paired, and re-reads on open and when the page returns", async () => {
    const status = vi.spyOn(api, "pairStatus").mockResolvedValue(unpaired);
    show();
    await screen.findByRole("heading", { name: "Pair this phone" });
    expect(streamOpen.size).toBe(0);
    expect(streamError.size).toBe(0);
    cleanup();
    status.mockResolvedValue(paired);
    show();
    await screen.findByText("app remote=true key=key1");
    // The text shows before the effect that subscribes runs: wait for the subscription.
    await waitFor(() => expect(streamOpen.size).toBe(1));
    const before = status.mock.calls.length;
    await act(async () => {
      for (const l of streamOpen) l();
    });
    expect(status.mock.calls.length).toBe(before + 1);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(status.mock.calls.length).toBe(before + 2);
  });

  it("starts the phone app once paired, and never on loopback, unpaired or on a remote: false answer", async () => {
    const status = vi.spyOn(api, "pairStatus").mockResolvedValue(unpaired);
    show();
    await screen.findByRole("heading", { name: "Pair this phone" });
    expect(startPhoneApp).not.toHaveBeenCalled();
    cleanup();
    status.mockResolvedValue({ remote: false, paired: false, signedOut: false });
    show();
    await screen.findByText("app remote=false key=null");
    cleanup();
    show("/", "localhost");
    expect(startPhoneApp).not.toHaveBeenCalled();
    cleanup();
    status.mockResolvedValue(paired);
    show();
    await screen.findByText("app remote=true key=key1");
    // The text shows before the effect that starts the phone app runs: wait for the call.
    await waitFor(() => expect(startPhoneApp).toHaveBeenCalledTimes(1));
    expect(startPhoneApp).toHaveBeenCalledWith(expect.any(Function));
  });

  it("reads the first status with a 4 s limit, and shows Can't reach the hive with Try again when it gives up", async () => {
    const status = vi.spyOn(api, "pairStatus").mockRejectedValue(new Error("timed out"));
    show();
    expect(status).toHaveBeenCalledWith({ timeoutMs: 4000 });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("Try again reads again with the same limit and shows the app once the hive answers", async () => {
    const status = vi.spyOn(api, "pairStatus").mockRejectedValue(new Error("down"));
    show();
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByText(/Can't reach the hive/)).toBeTruthy();
    status.mockResolvedValue(paired);
    await userEvent.click(again);
    expect(status).toHaveBeenCalledTimes(2);
    expect(status).toHaveBeenLastCalledWith({ timeoutMs: 4000 });
    expect(await screen.findByText("app remote=true key=key1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("treats a remote: false answer as the desktop", async () => {
    vi.spyOn(api, "pairStatus").mockResolvedValue({ remote: false, paired: false, signedOut: false });
    show();
    expect(await screen.findByText("app remote=false key=null")).toBeTruthy();
  });
});
