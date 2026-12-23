import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HiveEvent, RemoteInfo } from "@hive/shared";

const eventListeners = new Set<(e: HiveEvent) => void>();
const openListeners = new Set<() => void>();
vi.mock("../../api/events", async () => {
  const { useEffect, useRef } = await import("react");
  return {
    useHiveEvents: (handler: (e: HiveEvent) => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const l = (e: HiveEvent) => ref.current(e);
        eventListeners.add(l);
        return () => void eventListeners.delete(l);
      }, []);
    },
    useStreamOpen: (handler: () => void) => {
      const ref = useRef(handler);
      ref.current = handler;
      useEffect(() => {
        const l = () => ref.current();
        openListeners.add(l);
        return () => void openListeners.delete(l);
      }, []);
    },
  };
});

import { api } from "../../api/client";
import { RemoteContext } from "../remote";
import { RemoteAccessPanel } from "./RemoteAccessPanel";

const ADDRESS = "https://100.74.12.9:4317";
const CERTIFICATE = { url: "http://100.74.12.9:4317/", fingerprint: "AB:CD:EF" };
const base: RemoteInfo = { on: true, address: ADDRESS, problem: null, pairing: null, certificate: CERTIFICATE, phones: [] };
const phone = (over: Partial<RemoteInfo["phones"][number]> = {}): RemoteInfo["phones"][number] => ({
  id: "ph1",
  name: "iPhone · Safari",
  app: null,
  notifications: "not-asked",
  pairedAt: new Date(Date.now() - 3600_000).toISOString(),
  lastSeenAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over,
});

function show(info: RemoteInfo) {
  const remote = vi.spyOn(api, "remote").mockResolvedValue(info);
  render(<RemoteAccessPanel />);
  return remote;
}

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
beforeEach(() => {
  eventListeners.clear();
  openListeners.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  if (original) Object.defineProperty(navigator, "clipboard", original);
  else delete (navigator as { clipboard?: unknown }).clipboard;
});

describe("RemoteAccessPanel", () => {
  it("off: the switch and its line", async () => {
    show({ ...base, on: false, address: null });
    expect(await screen.findByText("Off: the hive answers only on this desktop.")).toBeTruthy();
    const sw = screen.getByRole("switch", { name: "Let your phone in over Meshnet" });
    expect((sw as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText("Pair a phone")).toBeNull();
  });

  it("turning it on patches and shows the answer", async () => {
    show({ ...base, on: false, address: null });
    const patch = vi.spyOn(api, "patchRemote").mockResolvedValue(base);
    await userEvent.click(await screen.findByRole("switch"));
    expect(patch).toHaveBeenCalledWith(true);
    expect(await screen.findByText("✓ Meshnet is up. Open this on your phone:")).toBeTruthy();
  });

  it("up: the address, Copy and the firewall note", async () => {
    show(base);
    expect(await screen.findByText("✓ Meshnet is up. Open this on your phone:")).toBeTruthy();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(
      screen.getByText(/firewall lets Node accept connections, and that NordVPN\s+lets the phone reach this device/),
    ).toBeTruthy();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(ADDRESS);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("up: asks to trust the hive's certificate on the phone once, with its page's code and its fingerprint", async () => {
    show(base);
    const group = await screen.findByRole("group", { name: "Trust the hive on the phone" });
    expect(within(group).getByRole("img", { name: "Code for the page that installs the hive's certificate" })).toBeTruthy();
    expect(within(group).getByText(CERTIFICATE.url)).toBeTruthy();
    expect(within(group).getByText(CERTIFICATE.fingerprint)).toBeTruthy();
    expect(group.textContent).toContain("Once per phone, before you pair it.");
  });

  it("down: has no certificate step", async () => {
    show({ ...base, address: null, certificate: null });
    expect(await screen.findByText("Meshnet isn't up, so your phone can't reach the hive.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Trust the hive on the phone" })).toBeNull();
  });

  it("Copy says it couldn't copy without a clipboard, and when writeText rejects", async () => {
    show(base);
    delete (navigator as { clipboard?: unknown }).clipboard;
    await userEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeTruthy();
    cleanup();
    show(base);
    const writeText = vi.fn().mockRejectedValue(new Error("no"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Couldn't copy" })).toBeTruthy();
  });

  it("Meshnet down: says so, offers Check again, and greys Pair a phone with its reason", async () => {
    show({ ...base, address: null });
    expect(await screen.findByText("Meshnet isn't up, so your phone can't reach the hive.")).toBeTruthy();
    expect(screen.getByText(/The hive still runs here, on localhost/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Pair a phone" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Pair a phone: Meshnet isn't up.")).toBeTruthy();
    const check = vi.spyOn(api, "checkRemote").mockResolvedValue(base);
    await userEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(check).toHaveBeenCalled();
    expect(await screen.findByText("✓ Meshnet is up. Open this on your phone:")).toBeTruthy();
  });

  it("a problem shows the same way", async () => {
    show({ ...base, address: null, problem: "Couldn't listen on 100.74.12.9:4317: in use" });
    expect(await screen.findByText("Couldn't listen on 100.74.12.9:4317: in use")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
  });

  it("Pair a phone opens an offer: QR, passphrase, link, countdown and Cancel", async () => {
    show(base);
    const offer = {
      ...base,
      pairing: {
        link: `${ADDRESS}/pair/abc`,
        passphrase: "maple river quiet falcon",
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      },
    };
    const open = vi.spyOn(api, "openPairing").mockResolvedValue(offer);
    await userEvent.click(await screen.findByRole("button", { name: "Pair a phone" }));
    expect(open).toHaveBeenCalled();
    const group = await screen.findByRole("group", { name: "Pair a phone" });
    expect(within(group).getByRole("img", { name: /Pairing code/ })).toBeTruthy();
    expect(within(group).getByText("maple river quiet falcon")).toBeTruthy();
    expect(within(group).getByText(`One-time link: ${ADDRESS}/pair/abc`)).toBeTruthy();
    expect(group.textContent).toMatch(/\b(9:5\d|10:00) left/);
    const cancel = vi.spyOn(api, "cancelPairing").mockResolvedValue(base);
    await userEvent.click(within(group).getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("group", { name: "Pair a phone" })).toBeNull());
  });

  it("counts down and reads again when the offer runs out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const offer = {
      ...base,
      pairing: { link: `${ADDRESS}/pair/abc`, passphrase: "a b c d", expiresAt: new Date(Date.now() + 3000).toISOString() },
    };
    const remote = show(offer);
    await screen.findByRole("group", { name: "Pair a phone" });
    remote.mockResolvedValue(base);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    await waitFor(() => expect(screen.queryByRole("group", { name: "Pair a phone" })).toBeNull());
  });

  it("no phone: says so, and greys Sign out all phones with its reason", async () => {
    show(base);
    expect(await screen.findByText("No phone is paired yet.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sign out all phones" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Sign out all phones: no phone is paired.")).toBeTruthy();
    expect(screen.getByText("Turning Remote access off signs out every paired phone too, and stops their notifications.")).toBeTruthy();
  });

  it("lists paired phones, and Sign out all phones asks first, then signs out", async () => {
    // A fixed afternoon, so the phone paired an hour ago is always "today": run between 00:00 and 01:00, it was yesterday.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 15, 0));
    show({ ...base, phones: [phone()] });
    expect(await screen.findByText("iPhone · Safari")).toBeTruthy();
    expect(screen.getByText(/Paired today \d\d:\d\d · last seen 5 min ago/)).toBeTruthy();
    const out = vi.spyOn(api, "signOutPhones").mockResolvedValue(base);
    await userEvent.click(screen.getByRole("button", { name: "Sign out all phones" }));
    expect(out).not.toHaveBeenCalled();
    const confirm = screen.getByRole("group", { name: "Sign out all phones" });
    expect(within(confirm).getByText("Sign out all phones? Each one has to pair again before it gets back in, and gets no more notifications.")).toBeTruthy();
    await userEvent.click(within(confirm).getByRole("button", { name: "Sign out all phones" }));
    expect(out).toHaveBeenCalled();
    expect(await screen.findByText("No phone is paired yet.")).toBeTruthy();
  });

  it("an expired phone says so, and Pair again opens the code and moves to it", async () => {
    const old = phone({ name: "Android · Chrome", app: "installed", expired: true });
    show({ ...base, phones: [old, phone({ id: "ph2" })] });
    const row = (await screen.findByText("Android · Chrome")).closest("li")!;
    expect(within(row).getByText("Expired")).toBeTruthy();
    expect(within(row).getByText("Not used for 90 days.")).toBeTruthy();
    expect(within(row).queryByText("Installed")).toBeNull();
    expect(screen.getAllByText("Expired")).toHaveLength(1);
    const pairing = { link: `${ADDRESS}/pair/abc`, passphrase: "one two three four", expiresAt: new Date(Date.now() + 600_000).toISOString() };
    const open = vi.spyOn(api, "openPairing").mockResolvedValue({ ...base, pairing, phones: [old] });
    await userEvent.click(within(row).getByRole("button", { name: "Pair again: Android · Chrome" }));
    expect(open).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("group", { name: "Pair a phone" })));
  });

  it("Sign out on one phone asks first, names it, and signs out that one", async () => {
    const other = phone({ id: "ph2", name: "Android · Chrome" });
    show({ ...base, phones: [phone(), other] });
    const out = vi.spyOn(api, "signOutPhone").mockResolvedValue({ ...base, phones: [other] });
    await userEvent.click(await screen.findByRole("button", { name: "Sign out iPhone · Safari" }));
    expect(out).not.toHaveBeenCalled();
    const confirm = screen.getByRole("group", { name: "Sign out iPhone · Safari" });
    expect(document.activeElement).toBe(confirm);
    expect(confirm.closest("li")!.textContent).toContain("iPhone · Safari");
    expect(within(confirm).getByText(/^Sign out iPhone · Safari, paired .+\? It has to pair again .+ Your other phones stay signed in\.$/)).toBeTruthy();
    await userEvent.click(within(confirm).getByRole("button", { name: "Sign out" }));
    expect(out).toHaveBeenCalledExactlyOnceWith("ph1");
    await waitFor(() => expect(screen.queryByText("iPhone · Safari")).toBeNull());
    expect(screen.getByText("Android · Chrome")).toBeTruthy();
  });

  it("asks about one thing at a time, and Cancel leaves the phone", async () => {
    show({ ...base, phones: [phone(), phone({ id: "ph2", name: "Android · Chrome", expired: true })] });
    const out = vi.spyOn(api, "signOutPhone");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out Android · Chrome" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign out all phones" }));
    expect(screen.queryByRole("group", { name: "Sign out Android · Chrome" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Sign out Android · Chrome" }));
    expect(screen.queryByRole("group", { name: "Sign out all phones" })).toBeNull();
    await userEvent.click(within(screen.getByRole("group", { name: "Sign out Android · Chrome" })).getByRole("button", { name: "Cancel" }));
    expect(out).not.toHaveBeenCalled();
    expect(screen.getByText("Android · Chrome")).toBeTruthy();
  });

  it("Cancel on the confirm leaves the phones", async () => {
    show({ ...base, phones: [phone()] });
    const out = vi.spyOn(api, "signOutPhones");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out all phones" }));
    const confirm = screen.getByRole("group", { name: "Sign out all phones" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(out).not.toHaveBeenCalled();
    expect(screen.getByText("iPhone · Safari")).toBeTruthy();
  });

  it("reads again on remote.updated and when the stream opens", async () => {
    const remote = show(base);
    await screen.findByText("No phone is paired yet.");
    remote.mockResolvedValue({ ...base, phones: [phone({ name: "Android · Chrome" })] });
    await act(async () => {
      for (const l of eventListeners) l({ type: "remote.updated" });
    });
    expect(await screen.findByText("Android · Chrome")).toBeTruthy();
    remote.mockResolvedValue({ ...base, phones: [] });
    await act(async () => {
      for (const l of openListeners) l();
    });
    expect(await screen.findByText("No phone is paired yet.")).toBeTruthy();
    expect(remote).toHaveBeenCalledTimes(3);
  });

  it("over Meshnet it only says it's managed on the desktop, and asks nothing", () => {
    const remote = vi.spyOn(api, "remote");
    render(
      <RemoteContext.Provider value={{ remote: true, mockupKey: "k" }}>
        <RemoteAccessPanel />
      </RemoteContext.Provider>,
    );
    expect(screen.getByText("Remote access is managed on your desktop.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(remote).not.toHaveBeenCalled();
  });

  it("each phone row says whether it's installed and what its notifications are, and where they're set", async () => {
    show({
      ...base,
      phones: [
        phone({ id: "a", name: "Pixel", app: "installed", notifications: "on" }),
        phone({ id: "b", name: "Galaxy", app: "browser", notifications: "off" }),
        phone({ id: "c", name: "Nokia", app: null, notifications: "not-asked" }),
        phone({ id: "d", name: "Moto", app: "installed", notifications: "blocked" }),
      ],
    });
    const rows = (await screen.findAllByRole("listitem")).filter((li) => li.textContent?.includes("Paired")) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(rows).toHaveLength(4);
    expect(within(rows[0]).getByText("Installed")).toBeTruthy();
    expect(within(rows[0]).getByText("Notifications on")).toBeTruthy();
    expect(within(rows[1]).getByText("In Chrome")).toBeTruthy();
    expect(within(rows[1]).getByText("Notifications off")).toBeTruthy();
    expect(within(rows[2]).queryByText("Installed")).toBeNull();
    expect(within(rows[2]).queryByText("In Chrome")).toBeNull();
    expect(within(rows[2]).getByText("Notifications not turned on")).toBeTruthy();
    expect(within(rows[3]).getByText("Android blocks notifications").className).toMatch(/notifyWarning/);
    expect(within(rows[0]).getByText("Its notifications are set on the phone.")).toBeTruthy();
    expect(within(rows[0]).getByText("Notifications on").className).not.toMatch(/notifyWarning/);
  });

  // docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The desktop's Remote access panel.
  it("names a Chrome shortcut with its line, and words the blocked chip by what the phone runs as", async () => {
    show({
      ...base,
      phones: [
        phone({ id: "a", name: "Pixel", app: "shortcut", notifications: "on" }),
        phone({ id: "b", name: "Galaxy", app: "installed", notifications: "on" }),
        phone({ id: "c", name: "Moto", app: "browser", notifications: "on" }),
        phone({ id: "d", name: "Nokia", app: "shortcut", notifications: "blocked" }),
        phone({ id: "e", name: "Oppo", app: "browser", notifications: "blocked" }),
        phone({ id: "f", name: "Sony", app: null, notifications: "blocked" }),
        phone({ id: "g", name: "Vivo", app: "installed", notifications: "blocked" }),
      ],
    });
    const rows = (await screen.findAllByRole("listitem")).filter((li) => li.textContent?.includes("Paired"));
    expect(rows).toHaveLength(7);
    const [shortcut, installed, browser, ...blocked] = rows as [HTMLElement, HTMLElement, HTMLElement, ...HTMLElement[]];
    const LINE = "Its Settings has steps to try for a real app.";
    expect(within(shortcut).getByText("Chrome shortcut")).toBeTruthy();
    expect(within(shortcut).getByText(LINE)).toBeTruthy();
    const where = within(shortcut).getByText("Its notifications are set on the phone.");
    expect(where.compareDocumentPosition(within(shortcut).getByText(LINE)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(installed).getByText("Installed")).toBeTruthy();
    expect(within(installed).queryByText(LINE)).toBeNull();
    expect(within(browser).getByText("In Chrome")).toBeTruthy();
    expect(within(browser).queryByText(LINE)).toBeNull();

    for (const row of blocked.slice(0, 3)) {
      const chip = within(row).getByText("Chrome blocks notifications");
      expect(chip.className).toMatch(/notifyWarning/);
      expect(within(row).queryByText("Android blocks notifications")).toBeNull();
    }
    expect(within(blocked[3]!).getByText("Android blocks notifications").className).toMatch(/notifyWarning/);
    expect(within(blocked[2]!).queryByText("Chrome shortcut")).toBeNull();
    expect(within(blocked[2]!).queryByText("In Chrome")).toBeNull();
    expect(within(blocked[2]!).queryByText("Installed")).toBeNull();
  });

  it("says how notifications reach a phone", async () => {
    show({ ...base, phones: [] });
    expect(
      await screen.findByText(/Notifications reach a phone through Google's push service, encrypted so Google can't read them\. The phone still\s+reaches the hive only over Meshnet\./),
    ).toBeTruthy();
  });
});
