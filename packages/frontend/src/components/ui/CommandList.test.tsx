import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClaudeCommand } from "@hive/shared";
import { api } from "../../api/client";
import { TextBox } from "./TextBox";
import type { HiveCommand } from "./commandWord";

afterEach(() => vi.restoreAllMocks());

const cmd = (name: string, over: Partial<ClaudeCommand> = {}): ClaudeCommand => ({
  name,
  description: `${name} does things`,
  argumentHint: "",
  aliases: [],
  builtin: true,
  ...over,
});
const COMMANDS = [
  cmd("context", { description: "Show context usage" }),
  cmd("compact", { description: "Clear conversation history", argumentHint: "<instructions>" }),
  cmd("review-pr", { builtin: false, description: "Review a pull request" }),
];

function Box({
  hive = [],
  onSend = () => {},
  claude = { cardId: "c1" } as { cardId: string } | null,
  from,
  files = false,
}: {
  hive?: HiveCommand[];
  onSend?: () => void;
  claude?: { cardId: string } | null;
  from?: string;
  files?: boolean;
}) {
  const [value, setValue] = useState("");
  return (
    <TextBox
      aria-label="Box"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onSend={onSend}
      canSend
      files={files ? { source: { cardId: "c1" }, place: "above" } : undefined}
      commands={{ hive, claude, place: "above", from }}
    />
  );
}
const hiveEntry = (name: string, over: Partial<HiveCommand> = {}): HiveCommand => ({
  name,
  label: "Good · on to Mockup",
  enabled: true,
  reason: null,
  press: () => {},
  ...over,
});
/** A row by its name; the matched letters are bold, so its text is broken up. */
const findRow = (name: string) => screen.findByRole("option", { name: new RegExp(`^/${name}`) });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox");

describe("the / list", () => {
  it("asks once for each opening, lists the hive entries with Looking… until the answer, then matches locally", async () => {
    let resolve!: (answer: { commands: ClaudeCommand[] }) => void;
    const commands = vi.spyOn(api, "commands").mockImplementation(() => new Promise((r) => (resolve = r)));
    render(<Box hive={[hiveEntry("hive:good")]} />);
    await userEvent.type(box(), "/");
    expect(commands).toHaveBeenCalledTimes(1);
    expect(commands).toHaveBeenCalledWith({ cardId: "c1" });
    expect(screen.getByRole("listbox", { name: "Commands" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("/hive:good")).toBeInTheDocument();
    expect(screen.getByText("Looking…")).toBeInTheDocument();
    resolve({ commands: COMMANDS });
    expect(await findRow("context")).toBeInTheDocument();
    expect(screen.queryByText("Looking…")).toBeNull();
    await userEvent.type(box(), "con");
    expect(commands).toHaveBeenCalledTimes(1);
    const rows = screen.getAllByRole("option");
    expect(rows[0]).toHaveTextContent("/context");
    expect(rows[0]!.querySelector("strong")).toHaveTextContent("con");
  });

  it("shows each row's kind, argument hint and description, with the description as its title", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box hive={[hiveEntry("hive:good")]} />);
    await userEvent.type(box(), "/");
    const rows = await screen.findAllByRole("option");
    expect(rows).toHaveLength(6);
    expect(rows[0]).toHaveTextContent("/hive:goodHiveGood · on to Mockup");
    expect(rows[1]).toHaveTextContent("/hive:listHiveList the project's cards");
    expect(rows[2]).toHaveTextContent("/hive:read<card>HiveRead one of the project's cards");
    const compact = rows.find((r) => r.textContent?.startsWith("/compact"))!;
    expect(compact).toHaveTextContent("<instructions>");
    expect(compact).toHaveTextContent("Claude Code");
    expect(within(compact).getByText("Clear conversation history")).toHaveAttribute("title", "Clear conversation history");
    expect(rows.find((r) => r.textContent?.startsWith("/review-pr"))).toHaveTextContent("Yours");
  });

  it("names the card's worktree or the project in the key line, and ends at Esc with no Claude source", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const { unmount } = render(<Box />);
    await userEvent.type(box(), "/c");
    expect(
      await screen.findByText("↑ ↓ to move · Enter or Tab to pick · Esc to close · Commands for this card's worktree"),
    ).toBeInTheDocument();
    unmount();
    const again = render(<Box from="flux" claude={{ cardId: "c1" }} />);
    await userEvent.type(box(), "/c");
    expect(await screen.findByText(/Commands for flux$/)).toBeInTheDocument();
    again.unmount();
    render(<Box hive={[hiveEntry("hive:good")]} claude={null} />);
    await userEvent.type(box(), "/g");
    expect(screen.getByText("↑ ↓ to move · Enter or Tab to pick · Esc to close")).toBeInTheDocument();
  });

  it("writes /context and a space on Enter, and doesn't send", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    await userEvent.keyboard("{Enter}");
    expect(box()).toHaveValue("/context ");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("picks the highlighted entry with the arrows and Tab, and with a click", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    await userEvent.keyboard("{ArrowDown}{Tab}");
    expect(box()).toHaveValue("/compact ");
    await userEvent.clear(box());
    await userEvent.type(box(), "/rev");
    fireEvent.mouseDown(await screen.findByRole("option", { name: /review-pr/ }));
    expect(box()).toHaveValue("/review-pr ");
  });

  // docs/changelog/2026-12-24-pieces-that-met.md
  it("picks nothing on a right or middle click", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const press = vi.fn();
    render(<Box hive={[hiveEntry("hive:good", { press })]} />);
    await userEvent.type(box(), "/good");
    const row = await screen.findByRole("option", { name: /hive:good/ });
    fireEvent.mouseDown(row, { button: 2 });
    fireEvent.mouseDown(row, { button: 1 });
    expect(press).not.toHaveBeenCalled();
    expect(box()).toHaveValue("/good");
  });

  it("stays open, with the cursor in the box, on a press on its key line", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    await userEvent.click(screen.getByText(/to move/));
    expect(box()).toHaveFocus();
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("removes the word, keeps the rest of the box and presses a hive entry", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const press = vi.fn();
    const onSend = vi.fn();
    render(<Box hive={[hiveEntry("hive:good", { press })]} onSend={onSend} />);
    await userEvent.type(box(), "/good thanks");
    // The cursor goes back into the word.
    await userEvent.type(box(), "{Home}{ArrowRight}{ArrowRight}");
    await screen.findByRole("option", { name: /hive:good/ });
    await userEvent.keyboard("{Enter}");
    expect(press).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("thanks");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("does nothing on Enter for a greyed entry, which shows its reason, and never sends", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: [] });
    const press = vi.fn();
    const onSend = vi.fn();
    render(<Box hive={[hiveEntry("hive:sign-off", { enabled: false, reason: "Review the spec first", press })]} onSend={onSend} />);
    await userEvent.type(box(), "/sign");
    const row = await screen.findByRole("option", { name: /hive:sign-off/ });
    expect(row).toHaveAttribute("aria-disabled", "true");
    expect(row).toHaveTextContent("Review the spec first");
    await userEvent.keyboard("{Enter}");
    expect(press).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(box()).toHaveValue("/sign");
    fireEvent.mouseDown(row);
    expect(press).not.toHaveBeenCalled();
  });

  it("starts a bare / at the first row that can be picked, and shows a greyed row the arrows reach", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box hive={[hiveEntry("hive:good", { enabled: false, reason: "Answer first" }), hiveEntry("hive:pause")]} />);
    await userEvent.type(box(), "/");
    await findRow("context");
    expect(await findRow("hive:pause")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowUp}");
    expect(await findRow("hive:good")).toHaveAttribute("aria-selected", "true");
  });

  it("lets Enter pick a hive entry while it's still looking, and do nothing otherwise", async () => {
    vi.spyOn(api, "commands").mockImplementation(() => new Promise(() => {}));
    const press = vi.fn();
    const onSend = vi.fn();
    render(<Box hive={[hiveEntry("hive:good", { press })]} onSend={onSend} />);
    await userEvent.type(box(), "/zzz");
    expect(screen.getByText("Looking…")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(press).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.clear(box());
    await userEvent.type(box(), "/good");
    await userEvent.keyboard("{Enter}");
    expect(press).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("closes on Esc, taking Esc first, and opens again for a new word", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const escapes = vi.fn();
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") escapes();
    };
    window.addEventListener("keydown", onWindowKey);
    render(<Box />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    expect(box().parentElement).toHaveAttribute("data-takes-escape");
    await userEvent.keyboard("{Escape}");
    window.removeEventListener("keydown", onWindowKey);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box().parentElement).not.toHaveAttribute("data-takes-escape");
    expect(escapes).not.toHaveBeenCalled();
    expect(box()).toHaveValue("/con");
    // Moving to a new word opens the list again.
    await userEvent.clear(box());
    await userEvent.type(box(), "/c");
    expect(await findRow("context")).toBeInTheDocument();
  });

  it("lists only the hive entries when the read fails, with no error", async () => {
    vi.spyOn(api, "commands").mockRejectedValue(new Error("down"));
    render(<Box hive={[hiveEntry("hive:good")]} />);
    await userEvent.type(box(), "/");
    await waitFor(() => expect(screen.queryByText("Looking…")).toBeNull());
    expect(screen.getAllByRole("option").map((row) => row.textContent?.split("Hive")[0])).toEqual(["/hive:good", "/hive:list", "/hive:read<card>"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("closes a list with no matches, and the word is plain text", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/Users/me");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("closes for a word that names a hidden command, so Enter sends /clear instead of picking a description match", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/clea");
    expect(await findRow("compact")).toBeTruthy(); // "Clear conversation history"
    await userEvent.type(box(), "r");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await userEvent.keyboard("{Enter}");
    expect(box().value).toBe("/clear");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("fetches again each time it opens", async () => {
    const commands = vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    await userEvent.keyboard("{Escape}");
    await userEvent.clear(box());
    await userEvent.type(box(), "/c");
    await findRow("context");
    expect(commands).toHaveBeenCalledTimes(2);
  });

  it("drops a stale answer", async () => {
    const resolvers: ((answer: { commands: ClaudeCommand[] }) => void)[] = [];
    vi.spyOn(api, "commands").mockImplementation(() => new Promise((r) => resolvers.push(r)));
    render(<Box />);
    await userEvent.type(box(), "/c");
    await userEvent.keyboard("{Escape}");
    await userEvent.clear(box());
    await userEvent.type(box(), "/");
    resolvers[0]!({ commands: [cmd("stale")] });
    resolvers[1]!({ commands: COMMANDS });
    expect(await findRow("context")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /stale/ })).toBeNull();
  });

  it("doesn't open the @ list for the / word, and an @ word later in the box still opens it", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const files = vi.spyOn(api, "files").mockResolvedValue({ entries: [{ path: "a.md", folder: false, hit: null }], more: 0, from: "worktree", projectName: "m" });
    render(<Box files />);
    await userEvent.type(box(), "/con@x");
    expect(files).not.toHaveBeenCalled();
    await userEvent.clear(box());
    await userEvent.type(box(), "/context @a");
    expect(await screen.findByRole("listbox", { name: "Files" })).toBeInTheDocument();
    expect(screen.queryByRole("listbox", { name: "Commands" })).toBeNull();
    expect(files).toHaveBeenCalled();
  });

  it("fetches nothing without a Claude source", async () => {
    const commands = vi.spyOn(api, "commands");
    render(<Box hive={[hiveEntry("hive:good")]} claude={null} />);
    await userEvent.type(box(), "/g");
    expect(screen.getByRole("option", { name: /^\/hive:good/ })).toBeInTheDocument();
    expect(commands).not.toHaveBeenCalled();
  });

  it("highlights nothing partway through the text: Enter sends, and Tab picks the best", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "look at /con");
    const row = await findRow("context");
    expect(row).toHaveAttribute("aria-selected", "false");
    expect(box()).not.toHaveAttribute("aria-activedescendant");
    // A mouse resting on a row doesn't take Enter away from the box either.
    fireEvent.mouseMove(row);
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("look at /con");
    await userEvent.keyboard("{Tab}");
    expect(box()).toHaveValue("look at /context ");
  });

  it("picks the arrowed row with Enter partway, and doesn't send", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "look at /con");
    await findRow("context");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(box()).toHaveValue("look at /context ");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("lets Shift+Enter write a new line, and Ctrl+Enter press the box's button", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    const onSend = vi.fn();
    render(<Box onSend={onSend} />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("/con");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    expect(box()).toHaveValue("/con\n");
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter to an input method that is picking a word", async () => {
    vi.spyOn(api, "commands").mockResolvedValue({ commands: COMMANDS });
    render(<Box />);
    await userEvent.type(box(), "/con");
    await findRow("context");
    fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 });
    expect(box()).toHaveValue("/con");
  });
});
