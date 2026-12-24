import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { CantReach, Pair } from "./Pair";

afterEach(() => vi.restoreAllMocks());

function show(over: Partial<Parameters<typeof Pair>[0]> = {}) {
  const onPaired = vi.fn();
  const onHome = vi.fn();
  render(<Pair onPaired={onPaired} onHome={onHome} {...over} />);
  return { onPaired, onHome };
}

describe("Pair", () => {
  it("has a passphrase field that suits a phone", () => {
    show();
    const field = screen.getByLabelText("Passphrase");
    expect(field.getAttribute("autocapitalize")).toBe("none");
    expect(field.getAttribute("autocorrect")).toBe("off");
    expect(field.getAttribute("spellcheck")).toBe("false");
    expect(field.getAttribute("autocomplete")).toBe("off");
    expect(screen.getByRole("heading", { name: "Pair this phone" })).toBeTruthy();
  });

  it("posts the passphrase as typed, and reports the pairing", async () => {
    const pair = vi.spyOn(api, "pair").mockResolvedValue({ paired: true, mockupKey: "k" });
    const { onPaired } = show();
    await userEvent.type(screen.getByLabelText("Passphrase"), "Maple River quiet falcon{Enter}");
    expect(pair).toHaveBeenCalledWith({ passphrase: "Maple River quiet falcon" });
    await waitFor(() => expect(onPaired).toHaveBeenCalledWith({ paired: true, mockupKey: "k" }));
  });

  it("keeps Pair greyed while the field is empty", () => {
    show();
    expect((screen.getByRole("button", { name: "Pair" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a 400's text", async () => {
    const text =
      "That passphrase doesn't match, or it's more than 10 minutes old. Press Pair a phone on your desktop for a new one.";
    vi.spyOn(api, "pair").mockRejectedValue(new Error(text));
    const { onPaired } = show();
    await userEvent.type(screen.getByLabelText("Passphrase"), "wrong words here now");
    await userEvent.click(screen.getByRole("button", { name: "Pair" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(onPaired).not.toHaveBeenCalled();
  });

  it("says a phone was signed out", () => {
    show({ signedOut: true });
    expect(screen.getByText("This phone was signed out on your desktop.")).toBeTruthy();
  });

  it("says a phone wasn't used for 90 days, and how it gets back in", () => {
    show({ expired: true });
    expect(screen.getByRole("alert").textContent).toBe("This phone wasn't used for 90 days, so the hive signed it out.");
    expect(screen.getByText(/Pair it again to get back in/)).toBeTruthy();
  });

  it("shows a used link's error above the passphrase field", () => {
    show({ linkError: "This pairing link has been used, or it's more than 10 minutes old." });
    const error = screen.getByText("This pairing link has been used, or it's more than 10 minutes old.");
    expect(error.compareDocumentPosition(screen.getByLabelText("Passphrase")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says This phone is paired, with Go to Home", async () => {
    const { onHome } = show({ paired: true });
    expect(screen.getByRole("heading", { name: "This phone is paired" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Go to Home" }));
    expect(onHome).toHaveBeenCalled();
  });
});

describe("CantReach", () => {
  it("keeps its words and offers Try again, which reads again", async () => {
    const onRetry = vi.fn();
    render(<CantReach onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toBe(
      "Can't reach the hive. Check that Meshnet is on, on this phone and on your desktop.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
