import { useCallback, useEffect, useRef, type ComponentPropsWithRef, type KeyboardEvent } from "react";
import { registerUnsent, setFieldValue, takeUnsent } from "../unsentText";
import { useCardPicks } from "./CardPicks";
import { useCommands, type TextBoxCommands } from "./CommandList";
import { useFileMentions, type TextBoxFiles } from "./FileMentions";
import mentionStyles from "./FileMentions.module.css";
import { NO_PASSWORD_MANAGERS } from "./noPasswordManagers";

interface Props extends ComponentPropsWithRef<"textarea"> {
  /** What the box's button does. */
  onSend: () => void;
  /** Whether the box's button is enabled right now: the same value its `disabled` is worked out from. */
  canSend: boolean;
  /**
   * The key its unsent words are kept under across a restart's reload. Left out, it's the page's path and the box's
   * label, name or placeholder. `false` keeps nothing: for a box whose owner keeps its words another way.
   */
  keep?: string | false;
  /**
   * Turns on the @ list of the repo's files (docs/changelog/2026-12-23-file-list-with-at.md): which files, where the
   * list opens, and the class of the wrapper that then holds the textarea. Without it the box is a bare textarea.
   */
  files?: TextBoxFiles;
  /**
   * Turns on the `/` list of commands (docs/changelog/2026-12-23-command-list-with-slash.md): the hive's own entries,
   * whose Claude Code commands, and where the list opens. The box gets a wrapper, as with `files`.
   */
  commands?: TextBoxCommands;
}

/**
 * Every multi-line text box on the page (docs/DESIGN-PRINCIPLES.md, Keys). Enter, and Cmd/Ctrl/Alt+Enter, press the
 * box's button; Shift+Enter makes a new line. While the button is greyed out, Enter does nothing at all, and while an
 * input method is picking a word, its Enter only picks the word. It adds no class: each box keeps its own look.
 * It also registers its words for a reload (components/unsentText.ts), and takes its saved words back once, in place of
 * the words it started with. A box you haven't changed registers nothing, so its old words never cover newer ones.
 *
 * With `files` or `commands`, the open list's keys come first: Enter and Tab pick, and while it's still looking they do
 * nothing, so Enter never sends then; Esc closes the list before anything else takes it. With `commands.cards`, the word
 * after `/hive:read` lists cards in the same way. Only one list is ever open: a word starts with @, with / or with neither. A `/` word after other text highlights nothing until ↑ or ↓, so Enter
 * still sends there.
 */
export function TextBox({ onSend, canSend, onKeyDown, keep, files, commands, ref, ...rest }: Props) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  // What the box held as it appeared: an idea's saved text, or a line for each failed check.
  const start = useRef<string | null>(null);
  const setRef = useCallback(
    (element: HTMLTextAreaElement | null) => {
      own.current = element;
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );

  // Two boxes without a label of their own on one page need a `keep` each: numbered in the order they mount, they'd swap
  // words when a reload mounts them in another (docs/changelog/2026-12-24-pieces-that-met.md).
  const label = rest["aria-label"] ?? rest.name ?? rest.placeholder ?? "box";
  const base = keep === false ? null : (keep ?? `${window.location.pathname}|${label}`);
  useEffect(() => {
    if (base === null) return;
    const element = own.current;
    start.current ??= element?.value ?? "";
    const { key, off } = registerUnsent(base, () => {
      const now = own.current?.value ?? "";
      return now === start.current ? "" : now;
    });
    const saved = takeUnsent(key);
    if (saved !== null && element && element.value !== saved) setFieldValue(element, saved);
    return off;
  }, [base]);

  const mentions = useFileMentions(files, !!rest.disabled, rest.value, own);
  const slash = useCommands(commands, !!rest.disabled, rest.value, own);
  const cards = useCardPicks(commands, !!rest.disabled, rest.value, own);

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (slash.keyDown(event) || cards.keyDown(event) || mentions.keyDown(event)) return;
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key !== "Enter" || event.shiftKey) return; // Shift+Enter: the browser's new line
    // An IME is picking a word. Safari ends the composition before this keydown arrives, with keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (canSend) onSend();
  }

  if (!files && !commands) return <textarea enterKeyHint="send" {...rest} {...NO_PASSWORD_MANAGERS} ref={setRef} onKeyDown={keyDown} />;

  const readCaret = () => {
    mentions.readCaret();
    slash.readCaret();
    cards.readCaret();
  };
  const setFocused = (focused: boolean) => {
    mentions.setFocused(focused);
    slash.setFocused(focused);
    cards.setFocused(focused);
  };
  const { onChange, onSelect, onFocus, onBlur, onKeyUp } = rest;
  return (
    <div
      className={[mentionStyles.wrap, files?.className ?? commands?.className].filter(Boolean).join(" ")}
      data-takes-escape={mentions.open || slash.open || cards.open || undefined}
    >
      <textarea
        enterKeyHint="send"
        {...rest}
        {...(cards.open ? cards.boxAria : slash.open || !files ? slash.boxAria : mentions.boxAria)}
        {...NO_PASSWORD_MANAGERS}
        ref={setRef}
        onKeyDown={keyDown}
        onChange={(event) => {
          onChange?.(event);
          readCaret();
        }}
        onSelect={(event) => {
          onSelect?.(event);
          readCaret();
        }}
        onFocus={(event) => {
          onFocus?.(event);
          setFocused(true);
          readCaret();
        }}
        onBlur={(event) => {
          onBlur?.(event);
          setFocused(false);
        }}
        onKeyUp={(event) => {
          onKeyUp?.(event);
          readCaret();
        }}
      />
      {mentions.list}
      {slash.list}
      {cards.list}
    </div>
  );
}
