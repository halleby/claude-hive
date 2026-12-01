import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SoundPicker } from "./SoundPicker";

function show(onPlay = vi.fn()) {
  render(
    <SoundPicker sounds={["Glass", "Ping"]} picked="default" playing={null} disabled={false} onPick={vi.fn()} onPlay={onPlay} />,
  );
  return onPlay;
}

describe("SoundPicker's play buttons", () => {
  it("names each play button 'Play <name>', draws the start icon at md, and has no text", () => {
    show();
    for (const name of ["Glass", "Ping"]) {
      const button = screen.getByRole("button", { name: `Play ${name}` });
      const icon = button.querySelector('svg[data-icon="laneActions.start"]');
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("data-size", "md");
      expect(button.textContent).toBe("");
    }
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("plays the sound it's named for", async () => {
    const onPlay = show();
    await userEvent.click(screen.getByRole("button", { name: "Play Ping" }));
    expect(onPlay).toHaveBeenCalledWith("Ping");
  });
});
