import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LaneActionId, LaneActionState } from "@hive/shared";
import { LaneActionButtons } from "./LaneActionButtons";

const state = (id: LaneActionId, label: string, over: Partial<LaneActionState> = {}): LaneActionState => ({
  id,
  label,
  primary: false,
  enabled: true,
  reason: null,
  ...over,
});

const ACTIONS = [
  state("review", "Review"),
  state("send-back", "Send back", { primary: true }),
  state("retry", "Retry"),
  state("stop", "Stop"),
];

describe.each([
  ["the lane bar", true],
  ["next to Send", false],
])("LaneActionButtons in %s", (_place, compact) => {
  it("draws each action's icon before its label, which stays the button's name and only text", () => {
    render(<LaneActionButtons actions={ACTIONS} press={vi.fn()} busy={false} compact={compact} />);
    for (const action of ACTIONS) {
      const button = screen.getByRole("button", { name: action.label });
      expect(button.querySelector(`svg[data-icon="laneActions.${action.id}"]`)).not.toBeNull();
      expect(button).toHaveTextContent(new RegExp(`^${action.label}$`));
    }
  });

  it("shows Stop with the stop icon", () => {
    render(<LaneActionButtons actions={[state("stop", "Stop")]} press={vi.fn()} busy={false} compact={compact} />);
    expect(screen.getByRole("button", { name: "Stop" }).querySelector('svg[data-icon="laneActions.stop"]')).not.toBeNull();
  });

  it("keeps the icon on a greyed button", () => {
    render(
      <LaneActionButtons
        actions={[state("signoff", "Sign off", { enabled: false, reason: "Review first" })]}
        press={vi.fn()}
        busy={false}
        compact={compact}
      />,
    );
    const button = screen.getByRole("button", { name: "Sign off" });
    expect(button).toBeDisabled();
    expect(button.querySelector('svg[data-icon="laneActions.signoff"]')).not.toBeNull();
  });
});
