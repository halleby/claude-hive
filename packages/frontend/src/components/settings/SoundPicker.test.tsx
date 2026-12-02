import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { NotifyPlatform } from "@hive/shared";
import { SoundPicker } from "./SoundPicker";

function show(onPlay = vi.fn(), platform: NotifyPlatform = "macos", sounds = ["Glass", "Ping"]) {
  render(
    <SoundPicker platform={platform} sounds={sounds} picked="default" playing={null} disabled={false} onPick={vi.fn()} onPlay={onPlay} />,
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

describe("SoundPicker by system", () => {
  it("macOS keeps its tiles, with no play button on the default", () => {
    show();
    expect(screen.getByText("macOS default")).toBeInTheDocument();
    expect(screen.getByText("macOS's own notification sound")).toBeInTheDocument();
    expect(screen.getByText("macOS sounds")).toBeInTheDocument();
    expect(screen.getByText("Played with every notification.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play default" })).toBeNull();
  });

  it("Windows has None, Windows default with a play button, and Windows sounds", async () => {
    const onPlay = show(vi.fn(), "windows", ["Email", "Messaging", "Calendar reminder"]);
    expect(screen.getByText("Played by the toast itself, so Do not disturb mutes it with the toast.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /None/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Windows default/ })).toBeChecked();
    expect(screen.getByText("Windows' own notification sound")).toBeInTheDocument();
    expect(screen.getByText("Windows sounds")).toBeInTheDocument();
    for (const name of ["Email", "Messaging", "Calendar reminder"])
      expect(screen.getByRole("button", { name: `Play ${name}` })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Play default" }));
    expect(onPlay).toHaveBeenCalledWith("default");
  });

  it("other shows Default, naming no system", () => {
    show(vi.fn(), "other", []);
    expect(screen.getByRole("radio", { name: /^Default$/ })).toBeChecked();
    expect(screen.queryByText(/macOS|Windows/)).toBeNull();
  });
});
