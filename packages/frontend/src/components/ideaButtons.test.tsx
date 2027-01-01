// An idea's buttons on the desktop and on a phone (docs/changelog/2027-01-01-three-desktop-layouts.md): on the Ideas
// page Start leads and Edit and Delete are ghost buttons beside it, and on the card's page a greyed Save says why. A
// phone keeps its three buttons alike.
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardDetail, CardSummary, ProjectIdea, ProjectSummary, WaitLink } from "@hive/shared";
import { api } from "../api/client";
import { IdeaItem, type IdeaMode } from "./IdeaItem";
import { IdeaPanel } from "./IdeaPanel";
import { PHONE_QUERY } from "./phone";

beforeEach(() => {
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function window_(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({ media, matches: phone && media === PHONE_QUERY, addEventListener: () => {}, removeEventListener: () => {} })),
  );
}

const project = { id: "p1", name: "flux", path: "/r/p1", trustWarning: false, color: "blue" } as ProjectSummary;
const idea: ProjectIdea = {
  card: { id: "c1", projectId: "p1", title: "Bigger font", lane: "ideas", moveError: null, waitsFor: [] } as unknown as CardSummary,
  text: "Make it bigger.",
  fromChat: null,
};

function Item() {
  const [mode, setMode] = useState<IdeaMode>("view");
  return (
    <MemoryRouter>
      <ul>
        <IdeaItem idea={idea} project={project} mode={mode} onMode={setMode} onStarted={() => {}} onDeleted={() => {}} />
      </ul>
    </MemoryRouter>
  );
}

const variant = (name: string) => screen.getByRole("button", { name }).getAttribute("data-variant");

describe("an idea on the Ideas page", () => {
  it("leads with Start on the desktop: Edit and Delete are ghost buttons", () => {
    window_(false);
    render(<Item />);
    expect(variant("Start")).toBe("secondary");
    expect(variant("Edit")).toBe("ghost");
    expect(variant("Delete")).toBe("ghost");
  });

  it("keeps its three buttons alike on a phone", () => {
    window_(true);
    render(<Item />);
    expect(["Start", "Edit", "Delete"].map(variant)).toEqual(["secondary", "secondary", "secondary"]);
  });
});

const detail = { id: "c1", projectId: "p1", ideaTitle: "Bigger font", ideaText: "Make it bigger.", waitsFor: [] } as unknown as CardDetail;

function Panel() {
  const [title, setTitle] = useState(detail.ideaTitle);
  const [text, setText] = useState(detail.ideaText);
  const [waitsFor, setWaitsFor] = useState<WaitLink[]>(detail.waitsFor);
  return (
    <IdeaPanel
      detail={detail}
      title={title}
      text={text}
      onTitle={setTitle}
      onText={setText}
      waitsFor={waitsFor}
      onWaitsFor={setWaitsFor}
      onChanged={() => {}}
    />
  );
}

describe("an idea on its card's page", () => {
  it("says why Save is greyed, beside it", async () => {
    window_(false);
    render(<Panel />);
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(save.parentElement).toHaveTextContent("Nothing to save yet.");

    await userEvent.type(screen.getByLabelText("Title"), "!");
    expect(save).toBeEnabled();
    expect(screen.queryByText("Nothing to save yet.")).toBeNull();

    await userEvent.clear(screen.getByLabelText("Title"));
    expect(save).toBeDisabled();
    expect(save.parentElement).toHaveTextContent("An idea needs a title and a text.");
  });
});
