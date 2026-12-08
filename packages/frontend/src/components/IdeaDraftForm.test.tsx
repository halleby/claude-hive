// The chat's Make it an idea form: its fields scroll above its buttons on a phone, and Enter still adds
// (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, The phone).
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaDraft } from "@hive/shared";
import { api } from "../api/client";
import { IdeaDraftForm } from "./IdeaDraftForm";

beforeEach(() => {
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
});
afterEach(() => vi.restoreAllMocks());

const ready: IdeaDraft = { status: "ready", kind: "idea", title: "Font", text: "Bigger font", reason: "", phases: [] };

describe("IdeaDraftForm", () => {
  it("holds everything above the buttons in one box, with the actions row beside it in the form", () => {
    const { container } = render(<IdeaDraftForm projectId="p1" chatId="c1" draft={ready} onChanged={() => {}} />);
    const form = container.firstElementChild as HTMLElement;
    const fields = form.querySelector<HTMLElement>('[class*="fields"]')!;
    const actions = form.querySelector<HTMLElement>('[class*="actions"]')!;
    expect(fields.parentElement).toBe(form);
    expect(actions.parentElement).toBe(form);
    expect(fields.contains(screen.getByLabelText("Title"))).toBe(true);
    expect(fields.contains(screen.getByLabelText("Idea"))).toBe(true);
    expect(fields.contains(actions)).toBe(false);
    for (const name of ["Add", "Add & start", "Cancel"]) {
      expect(actions.contains(screen.getByRole("button", { name }))).toBe(true);
    }
  });

  it("still adds with Enter in the idea field", async () => {
    const add = vi.spyOn(api, "newCard").mockResolvedValue({} as Awaited<ReturnType<typeof api.newCard>>);
    render(<IdeaDraftForm projectId="p1" chatId="c1" draft={ready} onChanged={() => {}} />);
    await userEvent.type(screen.getByLabelText("Idea"), "{Enter}");
    expect(add).toHaveBeenCalled();
  });
});
