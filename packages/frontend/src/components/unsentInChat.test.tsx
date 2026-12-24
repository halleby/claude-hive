// What a restart's reload gives back where a page has more than one box (docs/changelog/2026-12-24-pieces-that-met.md).
import { useState } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { joinImages, type CardSummary, type IdeaDraft, type ProjectChatDetail, type ProjectIdea } from "@hive/shared";

vi.mock("../api/events", () => ({ useHiveEvents: () => {}, useStreamOpen: () => {}, subscribe: () => () => {}, onStreamOpen: () => () => {} }));

import { api } from "../api/client";
import { IdeaDraftForm } from "./IdeaDraftForm";
import { IdeaItem, type IdeaMode } from "./IdeaItem";
import { drop, imageId, picture, stubImages } from "./imageTestUtils";
import { PhaseListForm } from "./PhaseListForm";
import { ProjectChatPane } from "./ProjectChatPane";
import { saveUnsent } from "./unsentText";

const ready: IdeaDraft = { status: "ready", kind: "idea", title: "Font", text: "Adjustable.", reason: "", phases: [] };
const chat = (draft: IdeaDraft | null) =>
  ({ id: "ch1", projectId: "p1", title: "x", chat: [], pending: null, turnRunning: false, draft }) as unknown as ProjectChatDetail;
const pane = (detail: ProjectChatDetail) => (
  <MemoryRouter>
    <ProjectChatPane
      projectId="p1" projectName="flux" chatId="ch1" live={{ detail, streaming: "", activity: null }} onCreated={() => {}} onChanged={() => {}}
    />
  </MemoryRouter>
);
const images = () => screen.queryAllByRole("img", { name: "Image to send" }).map((img) => img.getAttribute("src"));

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(api, "waitOptions").mockResolvedValue({ options: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("after a reload", () => {
  it("the reply and the drafted idea each keep their own words, whichever box came first", async () => {
    const first = render(pane(chat(null)));
    await userEvent.type(screen.getByLabelText("Your message"), "my half reply");
    first.rerender(pane(chat(ready)));
    await userEvent.type(screen.getByLabelText("Idea"), " And per printer.");
    saveUnsent();
    cleanup();
    render(pane(chat(ready)));
    expect(screen.getByLabelText("Your message")).toHaveValue("my half reply");
    expect(screen.getByLabelText("Idea")).toHaveValue("Adjustable. And per printer.");
  });

  it("the idea form keeps its images", async () => {
    stubImages();
    const form = <IdeaDraftForm projectId="p1" chatId="ch1" draft={ready} onChanged={() => {}} />;
    render(form);
    drop(screen.getByLabelText("Idea"), [picture()]);
    await waitFor(() => expect(images()).toEqual([`/api/images/${imageId(1)}`]));
    saveUnsent();
    cleanup();
    render(form);
    expect(images()).toEqual([`/api/images/${imageId(1)}`]);
  });

  it("each phase keeps its own images", async () => {
    stubImages();
    const phases: IdeaDraft = { ...ready, kind: "phases", phases: [{ title: "One", text: "First." }, { title: "Two", text: "Second." }] };
    const form = <PhaseListForm projectId="p1" chatId="ch1" draft={phases} onChanged={() => {}} />;
    render(form);
    drop(screen.getByLabelText("Idea of phase 2"), [picture()]);
    await waitFor(() => expect(images()).toEqual([`/api/images/${imageId(1)}`]));
    saveUnsent();
    cleanup();
    render(form);
    expect(images()).toHaveLength(1);
    const boxes = [1, 2].map((n) => screen.getByLabelText(`Idea of phase ${n}`));
    const image = screen.getByRole("img", { name: "Image to send" });
    expect(boxes[0]!.compareDocumentPosition(image) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("an idea's Edit gives back the images you changed, and keeps nothing of one you didn't", async () => {
    stubImages();
    const idea = {
      card: { id: "c1", projectId: "p1", title: "Bigger font", lane: "ideas", moveError: null, waitsFor: [] } as unknown as CardSummary,
      text: joinImages("Make it bigger.", [imageId(5), imageId(6)]), fromChat: null,
    } as ProjectIdea;
    const Harness = () => {
      const [mode, setMode] = useState<IdeaMode>("view");
      return (
        <MemoryRouter>
          <ul>
            <IdeaItem idea={idea} project={{ id: "p1", name: "flux" } as never} mode={mode} onMode={setMode} onStarted={() => {}} onDeleted={() => {}} />
          </ul>
        </MemoryRouter>
      );
    };
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    saveUnsent();
    expect(sessionStorage.length).toBe(0);
    await userEvent.click(screen.getAllByRole("button", { name: "Remove image" })[0]!);
    saveUnsent();
    cleanup();
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(images()).toEqual([`/api/images/${imageId(6)}`]);
  });
});

describe("the ✕ on an image", () => {
  it("hands the focus to the next image's ✕, and the last one's to the box", async () => {
    stubImages();
    render(<IdeaDraftForm projectId="p1" chatId="ch1" draft={ready} onChanged={() => {}} />);
    drop(screen.getByLabelText("Idea"), [picture(), picture("b.png")]);
    await waitFor(() => expect(images()).toHaveLength(2));
    screen.getAllByRole("button", { name: "Remove image" })[0]!.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Remove image" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("Idea")).toHaveFocus();
  });
});
