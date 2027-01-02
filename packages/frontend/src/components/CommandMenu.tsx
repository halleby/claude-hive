import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useMatch, useNavigate } from "react-router";
import type { BoardResponse } from "@hive/shared";
import { api } from "../api/client";
import type { IconName } from "../icons/icons";
import { menuRows, TYPED_IDEA, type MenuRow } from "./commandMenuRows";
import { closeCommandMenu, onMac, toggleCommandMenu, useCommandMenuOpen } from "./commandMenuStore";
import { useDeskLayout } from "./deskLayout";
import { useNewIdea } from "./newIdeaContext";
import { usePhoneWidth } from "./phone";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { useTheme } from "./theme";
import { Icon } from "./ui/Icon";
import { MarkSlot } from "./ui/MarkSlot";
import { ProjectMark } from "./ui/ProjectMark";
import { TextField } from "./ui/TextField";
import styles from "./CommandMenu.module.css";

/** Counts the board reads, so an answer to an earlier open is dropped. */
let ticket = 0;

/** The icon in front of a row's words. A project's row has its mark there instead. */
function rowIcon(row: MenuRow): IconName | null {
  switch (row.kind) {
    case "card":
      return `lanes.${row.card.lane}`;
    case "page":
      return row.icon;
    case "new-idea":
      return "navigation.new-idea";
    case "pause":
      return "laneActions.pause";
    case "resume":
      return "laneActions.resume";
    case "layout":
      return "navigation.settings";
    case "theme":
      return "navigation.theme";
    case "restart":
      return "navigation.restart";
    case "project":
      return null;
  }
}

/**
 * The command menu: Ctrl+K, or Cmd+K on a Mac, opens a search box on every page, and so does the header's "Jump to…".
 * A few letters jump to a card, a project's Chat or Ideas, or a page, or run an action: New idea, Pause or Resume a
 * card, a layout, a theme, Restart and update. It is mounted once, beside the routes, and holds the key whether it is
 * open or not.
 */
export function CommandMenu() {
  const open = useCommandMenuOpen();

  // In the capture phase, so a text box that keeps its own keys never holds this one back.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key?.toLowerCase() !== "k" || event.shiftKey || event.altKey || event.repeat) return;
      if (onMac() ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return;
      // The browser's own Ctrl+K (its search field) doesn't run.
      event.preventDefault();
      toggleCommandMenu();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return open ? <Menu /> : null;
}

/**
 * The open menu. It mounts with each open, so the field starts empty, and it reads the board once: what it lists is
 * the board as it was then, every project of it, whatever the Projects filter shows.
 */
function Menu() {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const navigate = useNavigate();
  const { openNewIdea } = useNewIdea();
  const { layout, setLayout } = useDeskLayout();
  const { choice, setChoice } = useTheme();
  const { info, openPanel } = useRestart();
  const { remote } = useRemote();
  const phone = usePhoneWidth();
  // The mockup's page has a bar of its own and no header, so nothing there draws New idea's form or Restart and
  // update's panel: their rows are left out. New idea would otherwise stay open unseen, and show on the next page.
  const header = useMatch("/cards/:id/mockup") === null;

  const [query, setQuery] = useState("");
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [failed, setFailed] = useState(false);
  // The highlighted row, by its own id: null is the first row, so the highlight is there as soon as a row is.
  const [picked, setPicked] = useState<string | null>(null);
  // The Pause or Resume row whose call runs: until it answers, no row runs.
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fieldRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  // Whether closing gives the focus back to what had it: not after a jump, where the new page takes it.
  const giveBack = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The menu is modal: while it is open the cursor stays in its field. What stands open under it can still take Esc
  // first, on the document or the window in the capture phase (the project mark's picker, Waits for's list), and
  // gives the cursor to its own button as it closes. Without the listener the menu would stay open with no key
  // reaching it. It goes before the focus is given back, in the same clean-up, so it never takes that focus too.
  useLayoutEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    fieldRef.current?.focus();
    function onFocusIn(event: FocusEvent) {
      const dialog = dialogRef.current;
      if (!dialog || !(event.target instanceof Node) || dialog.contains(event.target)) return;
      fieldRef.current?.focus();
    }
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      if (giveBack.current && before?.isConnected) before.focus();
    };
  }, []);

  useEffect(() => {
    const mine = ++ticket;
    api
      .board()
      .then((answer) => {
        if (mine === ticket) setBoard(answer);
      })
      .catch(() => {
        if (mine === ticket) setFailed(true);
      });
    return () => {
      ticket++;
    };
  }, []);

  const restart = !!info?.on && !remote;
  const result = useMemo(
    () => menuRows(query, { board, phone, restart, header, layout, theme: choice }),
    [query, board, phone, restart, header, layout, choice],
  );
  const rows = useMemo(() => result.groups.flatMap((group) => group.rows), [result]);
  const found = rows.findIndex((row) => row.id === picked);
  const active = found === -1 ? 0 : found;
  const optionId = (index: number) => `${baseId}-row-${index}`;
  const activeId = rows.length > 0 ? optionId(active) : undefined;

  // jsdom has no scrollIntoView.
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  function close(focusBack: boolean) {
    giveBack.current = focusBack;
    closeCommandMenu();
  }

  async function hold(row: Extract<MenuRow, { kind: "pause" | "resume" }>) {
    setBusy(row.id);
    setError(null);
    try {
      await (row.kind === "pause" ? api.pause(row.card.id) : api.resume(row.card.id));
      if (mounted.current) close(true);
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error && err.message ? err.message : row.kind === "pause" ? "Couldn't pause the card." : "Couldn't resume the card.");
      setBusy(null);
    }
  }

  function run(row: MenuRow) {
    if (busy !== null) return;
    switch (row.kind) {
      case "card":
      case "project":
      case "page":
        close(false);
        void navigate(row.to);
        return;
      case "new-idea":
        // New idea's form takes the focus itself.
        close(false);
        if (row.title === null) openNewIdea();
        else openNewIdea({ title: row.title });
        return;
      case "layout":
        if (!row.current) setLayout(row.layout);
        close(true);
        return;
      case "theme":
        if (!row.current) setChoice(row.choice);
        close(true);
        return;
      case "restart":
        close(true);
        openPanel();
        return;
      case "pause":
      case "resume":
        void hold(row);
        return;
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        if (rows.length === 0) return;
        const next = (active + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length;
        setPicked(rows[next]!.id);
        return;
      }
      case "Enter": {
        // An input method is picking a word: Enter only picks the word.
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        const row = rows[active];
        // The cards aren't read yet, and the words may name one: the row that makes an idea of the words is
        // highlighted only because nothing else matches so far, so Enter waits for the cards.
        if (row?.id === TYPED_IDEA && board === null && !failed) return;
        if (row) run(row);
        return;
      }
      case "Escape":
        event.preventDefault();
        // Handled here only: what stands open under the menu listens for Escape too, and stays open.
        event.stopPropagation();
        close(true);
        return;
      case "Tab":
        // The field is the menu's one tab stop, so Tab stays where it is.
        event.preventDefault();
        return;
    }
  }

  const note = failed ? "Couldn't read the cards." : board === null ? "Looking for cards…" : null;
  let index = 0;

  return (
    <div className={styles.layer}>
      <div className={styles.scrim} data-testid="command-menu-scrim" onClick={() => close(true)} />
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        ref={dialogRef}
        aria-label="Command menu"
        data-takes-escape
        onKeyDown={onKeyDown}
        // A press on a row or beside one leaves the cursor in the field.
        onMouseDown={(event) => {
          if (event.target !== fieldRef.current) event.preventDefault();
        }}
      >
        <TextField
          ref={fieldRef}
          className={styles.field}
          role="combobox"
          aria-label="Search cards, projects, pages and actions"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Jump to a card, a project or a page, or run an action"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPicked(null);
          }}
        />
        {error !== null ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.results}>
          {note !== null ? (
            <p className={styles.note} role="status">
              {note}
            </p>
          ) : null}
          <div id={listId} className={styles.list} role="listbox" aria-label="Results">
            {result.groups.map((group) => {
              const labelId = `${baseId}-${group.id}`;
              return (
                <div key={group.id} className={styles.group} role="group" aria-labelledby={labelId}>
                  <div id={labelId} className={styles.groupLabel} role="presentation">
                    {group.label}
                  </div>
                  {group.rows.map((row) => {
                    const at = index++;
                    const icon = rowIcon(row);
                    return (
                      <div
                        key={row.id}
                        id={optionId(at)}
                        className={styles.row}
                        role="option"
                        aria-selected={at === active}
                        aria-disabled={busy !== null || undefined}
                        data-kind={row.kind}
                        data-state={row.kind === "card" ? (row.tone ?? undefined) : undefined}
                        onMouseMove={() => {
                          if (row.id !== rows[active]?.id) setPicked(row.id);
                        }}
                        onClick={() => run(row)}
                      >
                        {row.kind === "project" ? (
                          <MarkSlot size="sm">
                            <ProjectMark size="sm" color={row.project.color} icon={row.project.icon} />
                          </MarkSlot>
                        ) : icon ? (
                          <span className={styles.lead}>
                            <Icon name={icon} />
                          </span>
                        ) : null}
                        <span className={styles.label}>
                          {busy === row.id ? (row.kind === "pause" ? "Pausing…" : "Resuming…") : row.label}
                        </span>
                        {row.kind === "card" ? (
                          <span className={styles.meta}>
                            {row.project ? (
                              <>
                                <MarkSlot size="sm">
                                  <ProjectMark size="sm" color={row.project.color} icon={row.project.icon} />
                                </MarkSlot>
                                <span className={styles.project}>{row.project.name}</span>
                              </>
                            ) : null}
                            <span className={styles.where}>{row.where}</span>
                          </span>
                        ) : null}
                        {(row.kind === "layout" || row.kind === "theme") && row.current ? (
                          <span className={styles.current}>Current</span>
                        ) : null}
                      </div>
                    );
                  })}
                  {group.id === "cards" && result.cardsMatched > result.cardsShown ? (
                    <p className={styles.more} role="presentation">
                      {`${result.cardsShown} of ${result.cardsMatched} cards. Type more to narrow it.`}
                    </p>
                  ) : null}
                  {group.id === "needs-you" && result.cardsMatched > result.cardsShown ? (
                    <p className={styles.more} role="presentation">
                      {`${result.cardsShown} of ${result.cardsMatched} cards that need you. Home lists them all.`}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
        <p className={styles.keys}>
          <kbd>↑</kbd> <kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close
        </p>
      </div>
    </div>
  );
}
