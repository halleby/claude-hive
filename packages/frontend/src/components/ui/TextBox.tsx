import { useCallback, useEffect, useRef, type ComponentPropsWithRef, type KeyboardEvent } from "react";
import { registerUnsent, setFieldValue, takeUnsent } from "../unsentText";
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
}

/**
 * Every multi-line text box on the page (docs/DESIGN-PRINCIPLES.md, Keys). Enter, and Cmd/Ctrl/Alt+Enter, press the
 * box's button; Shift+Enter makes a new line. While the button is greyed out, Enter does nothing at all, and while an
 * input method is picking a word, its Enter only picks the word. It adds no class: each box keeps its own look.
 * It also registers its words for a reload (components/unsentText.ts), and takes its saved words back once, in place of
 * the words it started with. A box you haven't changed registers nothing, so its old words never cover newer ones.
 */
export function TextBox({ onSend, canSend, onKeyDown, keep, ref, ...rest }: Props) {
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

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key !== "Enter" || event.shiftKey) return; // Shift+Enter: the browser's new line
    // An IME is picking a word. Safari ends the composition before this keydown arrives, with keyCode 229.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (canSend) onSend();
  }

  return <textarea {...rest} {...NO_PASSWORD_MANAGERS} ref={setRef} onKeyDown={keyDown} />;
}
