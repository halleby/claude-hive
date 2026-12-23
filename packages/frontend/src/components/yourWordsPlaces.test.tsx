// Sent images outside the chat (docs/changelog/2026-12-23-pasted-images.md): Try it's earlier feedback, the stacked
// chat's closed row, and the viewer holding Esc so a chat's reply isn't stopped.
import { useRef } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { joinImages, type ChatItem } from "@hive/shared";
import { imageUrl } from "../api/client";
import { cardDetail } from "./cardFixtures";
import { chatRowLine } from "./ChatRow";
import { useEscToStop } from "./escToStop";
import { stubDialog } from "./imageTestUtils";
import { TryItFeedback } from "./TryItFeedback";
import { TextBox } from "./ui/TextBox";
import { useImageTray } from "./useImageTray";
import { YourWords } from "./YourWords";

const A = "0b6d7c4e-1f2a-4b3c-8d9e-0a1b2c3d4e5f";
const B = "9f8e7d6c-5b4a-4c3d-9e2f-1a0b9c8d7e6f";

describe("Try it's earlier feedback", () => {
  it("shows each round's images above its words, never the markers", () => {
    const detail = cardDetail({
      lane: "tryit",
      history: { plans: [], builds: [], checks: [], tryit: [{ kind: "feedback", text: joinImages("It crashes here.", [A]) }] },
    });
    function Feedback() {
      return <TryItFeedback detail={detail} text="" setText={() => {}} tray={useImageTray()} actions={[]} calls={{}} onMoved={() => {}} />;
    }
    const { container } = render(<Feedback />);
    expect(container.querySelector("img")).toHaveAttribute("src", imageUrl(A));
    expect(screen.getByText("It crashes here.")).toBeInTheDocument();
    expect(screen.queryByText(/\[\[image:/)).toBeNull();
  });
});

describe("the stacked chat's closed row", () => {
  it("names an image instead of showing its marker", () => {
    const items: ChatItem[] = [{ kind: "message", id: "m1", from: "you", text: joinImages("", [A]), at: "t" }];
    const line = chatRowLine({ items, turnRunning: false, activity: null, paused: false });
    expect(line).not.toContain("[[image:");
    expect(line).toMatch(/image/i);
  });
});

describe("the viewer and Esc", () => {
  function Screen({ onEsc }: { onEsc: () => void }) {
    const replyRef = useRef<HTMLTextAreaElement>(null);
    useEscToStop(replyRef, true, onEsc);
    return (
      <div>
        <TextBox ref={replyRef} aria-label="Reply" onSend={() => {}} canSend={false} />
        <YourWords text={joinImages("Look", [A, B])} caption={{ who: "You", lane: "refine" }}>
          {(words) => <p>{words}</p>}
        </YourWords>
      </div>
    );
  }

  it("takes Esc while open, so the reply isn't stopped; once closed, Esc stops it again", async () => {
    stubDialog();
    const onEsc = vi.fn();
    render(<Screen onEsc={onEsc} />);
    await userEvent.click(screen.getByRole("button", { name: "Open image 1 of 2" }));
    const viewer = document.querySelector("dialog")!;
    expect(viewer).toHaveAttribute("data-takes-escape");
    expect(within(viewer).getByText(/1 of 2/)).toBeInTheDocument();
    // showModal moves the focus into the dialog in a browser, so Esc's keydown lands there.
    fireEvent.keyDown(viewer, { key: "Escape" });
    expect(onEsc).not.toHaveBeenCalled();
    expect(viewer).not.toHaveAttribute("data-takes-escape");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onEsc).toHaveBeenCalledTimes(1);
  });
});
