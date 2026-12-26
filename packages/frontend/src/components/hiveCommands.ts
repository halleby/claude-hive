// The hive's own entries in a box's `/` list: the place's lane actions, named `hive:<name>`
// (docs/changelog/2026-12-23-command-list-with-slash.md).
import { HIVE_COMMAND_NAME, runStepQuestion, type CardDetail, type CommandSource, type LaneActionId, type LaneActionState } from "@hive/shared";
import type { TextBoxCommands } from "./ui/CommandList";
import type { HiveCommand } from "./ui/commandWord";

const NO_ACTIONS: HiveCommand[] = [];
const PRESS_RUNS = "Your last press is still on its way.";

/**
 * What an idea's box lists after `/`: `/hive:list` and `/hive:read` alone, since no session takes a command there. The
 * product owner reads them in the idea's text. No `cards`, as before a project is chosen, lists none after `/hive:read`.
 */
export function ideaCommands(cards: CommandSource | undefined): TextBoxCommands {
  return { hive: NO_ACTIONS, claude: null, cards, place: "below" };
}

/**
 * The actions that have a `hive:` name, as list entries, in the place's order: Stop, Send back, Start and Park have
 * none, so they're left out. Each entry carries the action's label and its greyed reason, and picking it presses the
 * action through the place's own press, so its confirm row and its error come from there. While a press of the place
 * runs (`busy`), all of them wait, as its buttons do.
 */
export function hiveCommandsOf(
  actions: readonly LaneActionState[], press: (action: LaneActionState) => void, busy = false,
): HiveCommand[] {
  return actions.flatMap((action) => {
    const name = (HIVE_COMMAND_NAME as Record<string, string | undefined>)[action.id];
    if (!name) return [];
    return [{ name, label: action.label, enabled: action.enabled && !busy, reason: action.reason ?? (busy ? PRESS_RUNS : null), press: () => press(action) }];
  });
}

/**
 * What a press from the `/` list asks first, where the lane bar's button goes ahead at once: Enter in a text box is
 * easier to press by accident than a button, and nothing undoes a step's run or a landing. Null for every other action.
 */
export function listQuestion(id: LaneActionId, card: Pick<CardDetail, "title" | "owed" | "result">): string | null {
  if (id === "run-step") return card.owed ? runStepQuestion(card.owed.name, card.result?.goesTo ?? "its place") : null;
  if (id === "land") return `Land “${card.title}” on main?`;
  if (id === "accept-land") return `Accept “${card.title}” and land it on main?`;
  if (id === "prepare-and-land") return `Prepare the card's worktree again and land “${card.title}” on main?`;
  if (id === "discard-and-land") return `Discard the uncommitted work in the card's worktree and land “${card.title}” on main?`;
  return null;
}
