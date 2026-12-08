import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./Switch";

describe("Switch", () => {
  it("is a switch with its label and description, and reports the new value", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch label="Sound" description="Plays a sound" checked={false} onChange={onChange} />);
    const sw = screen.getByRole("switch", { name: "Sound" });
    expect(sw).toHaveAccessibleDescription("Plays a sound");
    expect(sw).not.toBeChecked();
    expect(screen.getByText("Plays a sound")).toBeInTheDocument();
    await userEvent.click(sw);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<Switch label="Sound" checked onChange={onChange} />);
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("does nothing while disabled", async () => {
    const onChange = vi.fn();
    render(<Switch label="Sound" checked={false} disabled onChange={onChange} />);
    expect(screen.getByRole("switch")).toBeDisabled();
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("marks a compact row and puts its title on the whole row", () => {
    const { container, rerender } = render(<Switch label="Pause" checked={false} onChange={() => {}} />);
    const row = container.querySelector("label")!;
    expect(row).not.toHaveAttribute("data-compact");
    expect(row).not.toHaveAttribute("title");
    rerender(<Switch label="Pause" checked={false} onChange={() => {}} compact title="What it does." />);
    expect(row).toHaveAttribute("data-compact");
    expect(row).toHaveAttribute("title", "What it does.");
    expect(screen.getByRole("switch", { name: "Pause" })).toBeInTheDocument();
  });
});
