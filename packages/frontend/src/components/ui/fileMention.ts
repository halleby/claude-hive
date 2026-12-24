// The @ word a box's file list follows, and the text a pick writes
// (docs/changelog/2026-12-23-file-list-with-at.md). Pure but for
// `insertPick`, which edits the textarea the way typing would.
import type { FileMatch } from "@hive/shared";
import { setFieldValue } from "../unsentText";

/** An @ word the cursor is in: `start` is the `@`, `end` where the word ends, `query` what lies between `@` and the cursor. */
export interface Mention {
  start: number;
  end: number;
  query: string;
}

/** What may come right before an @ word's `@`, besides whitespace and the start of the text. */
const OPENERS = new Set(["(", "[", '"', "'", "`"]);

const isSpace = (char: string) => /\s/.test(char);

/**
 * The @ word the cursor is in, or null. An @ word starts with `@` at the start of the text, or right after whitespace
 * or an opening `(`, `[`, `"`, `'` or `` ` ``, and runs to the next whitespace; so `me@example.com` and `a@b` are none.
 * A selection that isn't empty is none either.
 */
export function mentionAt(value: string, caret: number, selectionEnd: number = caret): Mention | null {
  if (selectionEnd !== caret) return null;
  // The word the cursor is in: back to the whitespace before it, on to the whitespace after it.
  let start = caret;
  while (start > 0 && !isSpace(value[start - 1]!)) start -= 1;
  let end = caret;
  while (end < value.length && !isSpace(value[end]!)) end += 1;
  // The word's `@`: its first character, or its second after an opener, and at or before the cursor.
  let at = start;
  if (value[at] !== "@" && OPENERS.has(value[at] ?? "") && value[at + 1] === "@") at += 1;
  if (value[at] !== "@" || at >= caret) return null;
  return { start: at, end, query: value.slice(at + 1, caret) };
}

/** What a pick writes over the @ word, and where the cursor lands. */
export interface PickedText {
  /** The text that replaces `start..end`. */
  replacement: string;
  /** The box's whole text after the pick. */
  text: string;
  /** The cursor after the pick, in `text`. */
  caret: number;
}

/**
 * The pick: a file replaces the @ word with `` `path` `` and a space, unless a space already follows; a folder with
 * `@folder/` and no space, so the list goes on into it. A folder with a space in its path is written as a file is, since
 * the @ word would end at the space. The cursor lands after what was written.
 */
export function pickText(value: string, mention: Mention, match: FileMatch): PickedText {
  const after = value.slice(mention.end);
  const goesOn = match.folder && !/\s/.test(match.path);
  const replacement = goesOn ? `@${match.path}` : `\`${match.path}\`${after.startsWith(" ") ? "" : " "}`;
  const text = value.slice(0, mention.start) + replacement + after;
  // A file's cursor goes past its space, the one it wrote or the one already there.
  const caret = mention.start + replacement.length + (!goesOn && after.startsWith(" ") ? 1 : 0);
  return { replacement, text, caret };
}

/**
 * Writes a pick into the box as typing would: selects the @ word and inserts over it with `insertText`, so Ctrl+Z undoes
 * the pick and React's `onChange` fires. Where `execCommand` is missing or refuses (jsdom), `setFieldValue`
 * does the same for React. Then the cursor goes where `picked.caret` says.
 */
export function insertPick(box: HTMLTextAreaElement, mention: Mention, picked: PickedText): void {
  box.setSelectionRange(mention.start, mention.end);
  let inserted = false;
  try {
    inserted = typeof document.execCommand === "function" && document.execCommand("insertText", false, picked.replacement);
  } catch {
    inserted = false;
  }
  if (!inserted || box.value !== picked.text) {
    setFieldValue(box, picked.text);
  }
  box.setSelectionRange(picked.caret, picked.caret);
}
