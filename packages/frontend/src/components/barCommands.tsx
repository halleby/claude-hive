// The card page's boxes and its lane bar share one press (docs/changelog/2026-12-23-command-list-with-slash.md).
// The bar holds the confirm rows, the calls and the errors, and the boxes with a `/` list sit beside it in the lane's
// columns, so the bar hands its press up to `BarCommands` and the boxes read their entries from there.
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CardDetail, LaneActionState } from "@hive/shared";
import { hiveCommandsOf, listQuestion } from "./hiveCommands";
import type { TextBoxCommands } from "./ui/CommandList";
import type { HiveCommand } from "./ui/commandWord";

/** The bar's press for a pick from the list; `question` is what it asks where its button wouldn't. */
export type BarPress = (action: LaneActionState, question: string | null) => void;

const Entries = createContext<HiveCommand[]>([]);
const Bind = createContext<((press: BarPress | null) => void) | null>(null);
const Busy = createContext<(busy: boolean) => void>(() => {});

/** Around a lane's columns: `actions` are what the lane bar offers, so the list and the bar never differ. */
export function BarCommands({ detail, actions, children }: { detail: CardDetail; actions: readonly LaneActionState[]; children: ReactNode }) {
  const press = useRef<BarPress | null>(null);
  const bind = useCallback((next: BarPress | null) => {
    press.current = next;
  }, []);
  // One of the bar's presses is on its way: the list's entries wait with the bar's buttons.
  const [busy, setBusy] = useState(false);
  const entries = useMemo(
    () => hiveCommandsOf(actions, (action) => press.current?.(action, action.confirm ? null : listQuestion(action.id, detail)), busy),
    [actions, detail, busy],
  );
  return (
    <Bind.Provider value={bind}>
      <Busy.Provider value={setBusy}>
        <Entries.Provider value={entries}>{children}</Entries.Provider>
      </Busy.Provider>
    </Bind.Provider>
  );
}

/** The lane bar gives its press to the boxes around it, and whether one runs; outside `BarCommands` it does nothing. */
export function useBindBarPress(press: BarPress, busy: boolean): void {
  const bind = useContext(Bind);
  const say = useContext(Busy);
  useLayoutEffect(() => {
    say(busy);
    return () => say(false);
  }, [say, busy]);
  // Every render: the press reads the bar's own latest state.
  useLayoutEffect(() => {
    bind?.(press);
    return () => bind?.(null);
  });
}

/** A `/` list's entries and source, without where it opens: each box says that itself. */
export type BoxCommands = Omit<TextBoxCommands, "place" | "className">;

/**
 * Whether the lane's session takes Claude Code's own commands from you: Refine, Mockup and Spec, where a command is a
 * turn of its own. The other lanes' sessions, and an amendment's own turn, must end with a report, so the server
 * refuses a command there and the list offers the hive's entries alone.
 */
export function takesCommands(detail: Pick<CardDetail, "lane" | "amendment">): boolean {
  if (detail.lane === "refine" || detail.lane === "mockup") return true;
  return detail.lane === "spec" && !(detail.amendment && detail.amendment.signedOff === null && !detail.amendment.takenOver);
}

/**
 * What a card page's box lists after `/`: the lane bar's actions, and Claude Code's commands where the session takes
 * them; and after `/hive:read`, the project's other cards.
 */
export function useCardCommands(detail: Pick<CardDetail, "id" | "lane" | "amendment">): BoxCommands {
  const hive = useContext(Entries);
  return { hive, claude: takesCommands(detail) ? { cardId: detail.id } : null, cards: { cardId: detail.id } };
}
