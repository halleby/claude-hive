import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SessionHeading } from "./SessionHeading";
import { feedOf } from "./sessionFixtures";

describe("SessionHeading", () => {
  it("gives a session that can be resumed its command, with a Copy for it and one for the id", () => {
    render(<SessionHeading feed={feedOf([])} />);
    expect(screen.getByText("cd /work/flux/.claude/worktrees/c1 && claude --resume s1 --fork-session")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(2);
  });

  it("shows only the reason for a session that can't be resumed: no command, and no Copy for one", () => {
    render(<SessionHeading feed={feedOf([], { resumable: false, notResumable: "The transcript was never written." })} />);
    expect(screen.getByText("Can't be resumed: the transcript was never written.")).toBeInTheDocument();
    expect(screen.queryByText(/claude --resume/)).toBeNull();
    // The session's id still copies.
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(1);
    expect(screen.getByText("s1")).toBeInTheDocument();
  });

  it("says so in plain words when nothing says why it can't be resumed", () => {
    render(<SessionHeading feed={feedOf([], { resumable: false, notResumable: null })} />);
    expect(screen.getByText("Can't be resumed.")).toBeInTheDocument();
  });
});
