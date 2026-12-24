// The card list after `/hive:read` (docs/changelog/2026-12-24-hive-list-and-hive-read.md). `TextBox` runs `useCardPicks`
// when its `commands` carry `cards`, and draws `CardList` beside the other two lists; the keys go through the hook's
// `keyDown`, after the `/` list's and before the @ list's. The panel is the @ list's (FileMentions.module.css), as wide as
// its box; the rows are its own.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { LANES } from "@hive/shared";
import { api } from "../../api/client";
import { fullWhen, shortWhen } from "../when";
import type { TextBoxCommands } from "./CommandList";
import { cardWordAt, matchCards, type CardMatch, type CardWord, type ReadableCard } from "./commandWord";
import { keepBoxFocus, keepInView } from "./FileMentions";
import { insertPick, type PickedText } from "./fileMention";
import panel from "./FileMentions.module.css";
import styles from "./CardPicks.module.css";

const sameWord = (a: CardWord | null, b: CardWord | null) =>
  a === b || (!!a && !!b && a.start === b.start && a.end === b.end && a.query === b.query);

const EMPTY: ReadableCard[] = [];
const EMPTY_MATCHES: CardMatch[] = [];

export interface CardPicksState {
  open: boolean;
  boxAria: Record<string, string | undefined>;
  readCaret: () => void;
  setFocused: (focused: boolean) => void;
  /** The list's keys: true when the list took the key. */
  keyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  list: ReactNode;
}

/** What a pick writes over the card word: the card's id and a space, or the id alone when a space already follows. */
function pickedText(value: string, word: CardWord, id: string): PickedText {
  const after = value.slice(word.end);
  const spaced = after.startsWith(" ");
  const replacement = `${id}${spaced ? "" : " "}`;
  return {
    replacement,
    text: value.slice(0, word.start) + replacement + after,
    caret: word.start + replacement.length + (spaced ? 1 : 0),
  };
}

/**
 * The card list's state for one box. Inert without `commands.cards`. Active while the box has focus, isn't disabled,
 * the cursor is in the word after any `/hive:read` and Esc hasn't closed it for that word. Each time it becomes active it
 * asks `api.readableCards` once and keeps the answer while it stays active, with a ticket counter that drops a late
 * one; the page matches as you type, keeping the answer's order, newest first. Until the answer comes it shows
 * Looking…, and Enter and Tab do nothing. A failed read, or a query nothing matches, closes it, and the word is plain
 * text.
 */
export function useCardPicks(
  commands: TextBoxCommands | undefined,
  disabled: boolean,
  value: unknown,
  boxRef: RefObject<HTMLTextAreaElement | null>,
): CardPicksState {
  const source = commands?.cards;
  const [word, setWord] = useState<CardWord | null>(null);
  const [focused, setFocusedState] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [answer, setAnswer] = useState<{ key: string; cards: ReadableCard[] | null } | null>(null);
  const [highlight, setHighlight] = useState(0);
  const latest = useRef(0);
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const sourceKey = source ? ("cardId" in source ? `card:${source.cardId}` : `project:${source.projectId}`) : null;
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const active = sourceKey !== null && focused && !disabled && word !== null && dismissed !== word.start;
  const looking = active && answer?.key !== sourceKey;
  const failed = active && answer?.key === sourceKey && answer.cards === null;
  const cards = active && answer?.key === sourceKey ? (answer.cards ?? EMPTY) : EMPTY;
  const entries = useMemo(
    () => (active && !looking ? matchCards(word.query, cards) : EMPTY_MATCHES),
    // `word` is read for its query, which is all a match depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, looking, word?.query, cards],
  );
  const open = active && !failed && (looking || entries.length > 0);

  function readCaret() {
    const box = boxRef.current;
    if (!box || !sourceKey) return;
    const next = cardWordAt(box.value, box.selectionStart, box.selectionEnd);
    setWord((now) => (sameWord(now, next) ? now : next));
    setDismissed((was) => (was !== null && next?.start === was ? was : null));
  }

  useLayoutEffect(() => {
    if (focusedRef.current) readCaret();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // One read each time the list opens, kept while it stays open; a late answer for an earlier opening is dropped.
  useEffect(() => {
    if (!active) {
      latest.current += 1;
      setAnswer(null);
      return;
    }
    const ticket = ++latest.current;
    const key = sourceKey!;
    api.readableCards(sourceRef.current!).then(
      (found) => {
        if (ticket === latest.current) setAnswer({ key, cards: found.cards });
      },
      () => {
        if (ticket === latest.current) setAnswer({ key, cards: null });
      },
    );
  }, [active, sourceKey]);

  useEffect(() => setHighlight(0), [word?.query, answer]);

  // A list under its box is brought into view, then the box, which wins where both don't fit.
  const reveal = open && commands?.place === "below";
  const rows = entries.length;
  useLayoutEffect(() => {
    if (!reveal) return;
    panelRef.current?.scrollIntoView?.({ block: "nearest" });
    boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [reveal, rows, boxRef]);

  function pick(match: CardMatch) {
    const box = boxRef.current;
    if (!box) return;
    const now = cardWordAt(box.value, box.selectionStart, box.selectionEnd) ?? word;
    if (!now) return;
    insertPick(box, now, pickedText(box.value, now, match.card.id));
    readCaret();
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open || !word) return false;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return false;
    const modified = event.altKey || event.ctrlKey || event.metaKey;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        if (modified || event.shiftKey) return false;
        event.preventDefault();
        const count = entries.length;
        if (!looking && count > 0) setHighlight((h) => (event.key === "ArrowDown" ? (h + 1) % count : (h - 1 + count) % count));
        return true;
      }
      case "Enter":
      case "Tab": {
        // Shift+Enter is a new line, Shift+Tab moves back, and Ctrl+Enter presses the box's button, list or no list.
        if (event.shiftKey || modified) return false;
        event.preventDefault();
        const match = looking ? undefined : entries[Math.min(highlight, entries.length - 1)];
        if (match) pick(match);
        return true;
      }
      case "Escape": {
        event.preventDefault();
        event.stopPropagation();
        setDismissed(word.start);
        return true;
      }
      default:
        return false;
    }
  }

  const listId = `${id}-cards`;
  const optionId = (i: number) => `${id}-card-${i}`;

  return {
    open,
    boxAria: source
      ? {
          "aria-autocomplete": "list",
          "aria-controls": open ? listId : undefined,
          "aria-activedescendant": open && !looking && entries[highlight] ? optionId(highlight) : undefined,
        }
      : {},
    readCaret,
    setFocused: setFocusedState,
    keyDown,
    list: open ? (
      <CardList
        panelRef={panelRef}
        place={commands!.place}
        listId={listId}
        optionId={optionId}
        entries={entries}
        looking={looking}
        highlight={highlight}
        onPick={pick}
        onHover={setHighlight}
      />
    ) : null,
  };
}

const laneName = (lane: string) => LANES.find((l) => l.id === lane)?.name ?? lane;

function Title({ title, hit }: { title: string; hit: [number, number] | null }) {
  if (!hit || hit[0] >= hit[1] || hit[1] > title.length) return <>{title}</>;
  return (
    <>
      {title.slice(0, hit[0])}
      <strong>{title.slice(hit[0], hit[1])}</strong>
      {title.slice(hit[1])}
    </>
  );
}

interface ListProps {
  panelRef: RefObject<HTMLDivElement | null>;
  place: TextBoxCommands["place"];
  listId: string;
  optionId: (i: number) => string;
  entries: CardMatch[];
  looking: boolean;
  highlight: number;
  onPick: (match: CardMatch) => void;
  onHover: (i: number) => void;
}

/**
 * The list itself: a `listbox` of `option`s in the order given, each a card's title with its matched letters in bold
 * on up to two lines, and under it its lane and a short time, with the full date as its tooltip: when a card in Done
 * ended there, or when any other card was made. The id isn't shown; a pick writes it. Looking…
 * while the answer is on its way; and the keys. A row picks on mousedown, so the box keeps the focus.
 */
export function CardList({ panelRef, place, listId, optionId, entries, looking, highlight, onPick, onHover }: ListProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const now = Date.now();

  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.children[highlight];
    if (!list || looking || !(row instanceof HTMLElement)) return;
    keepInView(list, row);
  }, [highlight, entries, looking]);

  return (
    <div ref={panelRef} className={panel.panel} data-place={place} onMouseDown={keepBoxFocus}>
      <ul ref={listRef} className={`${panel.list} ${styles.list}`} role="listbox" id={listId} aria-label="Cards" aria-busy={looking || undefined}>
        {looking ? (
          <li className={panel.looking} role="option" aria-disabled="true" aria-selected="false">
            Looking…
          </li>
        ) : (
          entries.map((match, i) => (
            <li
              key={match.card.id}
              id={optionId(i)}
              className={`${panel.option} ${styles.row}`}
              title={match.card.title}
              role="option"
              aria-selected={i === highlight}
              onMouseDown={(event) => {
                event.preventDefault();
                if (event.button === 0) onPick(match);
              }}
              onMouseMove={() => onHover(i)}
            >
              <span className={styles.title}>
                <Title title={match.card.title} hit={match.hit} />
              </span>
              <span className={styles.lane}>{laneName(match.card.lane)}</span>
              <time
                className={styles.time}
                dateTime={match.card.at}
                title={`${match.card.lane === "done" ? "Done" : "Made"} ${fullWhen(match.card.at)}`}
              >
                {shortWhen(match.card.at, now)}
              </time>
            </li>
          ))
        )}
      </ul>
      <p className={panel.keys}>↑ ↓ to move · Enter or Tab to pick · Esc to name it in your words</p>
    </div>
  );
}
