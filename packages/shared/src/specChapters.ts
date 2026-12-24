/** The spec's chapters shown open above the full spec (docs/changelog/2026-11-28-spec-outcome-and-key-decisions.md). */
export const OPEN_CHAPTERS = ["Outcome", "Key decisions"];

/**
 * The named `##` chapters of a spec's Markdown, each with its own heading, in the order the spec has them. A chapter
 * runs to the next `#` or `##` heading. Names match without regard to case, and a `#` inside a fenced code block
 * isn't a heading.
 */
export function specChapters(text: string, names: string[] = OPEN_CHAPTERS): string[] {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const chapters: string[] = [];
  let current: string[] | null = null;
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (fence !== null) {
      // A closing fence carries no info string: "```ts" inside a ``` block is code.
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = null;
    } else {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (open) fence = open;
      // An empty "##" is a heading too, and ends a chapter.
      const heading = open ? null : /^ {0,3}(#{1,2})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (heading) {
        if (current) chapters.push(current.join("\n").trim());
        current = heading[1] === "##" && wanted.has((heading[2] ?? "").toLowerCase()) ? [line] : null;
        continue;
      }
    }
    current?.push(line);
  }
  if (current) chapters.push(current.join("\n").trim());
  return chapters;
}

/** The Outcome's start label, on a trimmed line: `**What you get:**`, the colon inside or outside the bold, any case. */
const WHAT_YOU_GET = /^\*\*what you get(?::\*\*|\*\*:)$/i;
/** A bold label ends What you get: an unindented line that is only bold text ending in a colon. */
const BOLD_LABEL = /^\*\*[^*]+(?::\*\*|\*\*:)[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;

/**
 * The Markdown under the Outcome's "What you get" label, trimmed; null when there's none
 * (docs/specs/2026-12-01-what-you-get-on-home-s-refine-and-spec-e.md). It reads the Outcome chapter as `specChapters`
 * does, and runs to the next bold label, such as `**How to verify:**`, a heading, or the chapter's end. An indented
 * all-bold line (a hard-wrapped bullet's continuation), a bold line with no colon and anything inside a code fence
 * never end it.
 */
export function whatYouGet(specText: string | null): string | null {
  const outcome = specText === null ? undefined : specChapters(specText, ["Outcome"])[0];
  if (outcome === undefined) return null;
  let taken: string[] | null = null;
  let fence: string | null = null;
  for (const line of outcome.split("\n")) {
    if (fence !== null) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = null;
    } else {
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (open) {
        fence = open;
      } else if (taken === null) {
        if (WHAT_YOU_GET.test(line.trim())) taken = [];
        continue;
      } else if (BOLD_LABEL.test(line) || HEADING.test(line)) {
        break;
      }
    }
    taken?.push(line);
  }
  const text = taken?.join("\n").trim();
  return text ? text : null;
}

/**
 * The spec's `## Outcome` section: the lines after that heading up to the next `## ` heading, trimmed. Null when
 * the spec has no such section, or no text.
 */
export function outcomeSection(text: string | null): string | null {
  if (!text) return null;
  // \r\n too: a spec checked out on Windows ends its lines that way, and "## Outcome\r" wouldn't match the heading.
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => /^##[ \t]+Outcome[ \t]*$/.test(line));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##[ \t]/.test(lines[i] ?? "")) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join("\n").trim();
  return body === "" ? null : body;
}

/** One How to verify bullet. */
export interface VerifyBullet {
  /** The bullet's Markdown, as written (its lines, without the list marker). */
  markdown: string;
  /** The bullet's lines trimmed and joined with single spaces: the tick key and the tester's match key. */
  key: string;
  /** The bullet's bold lead without the `**` and the trailing colon, if it starts with one, else null. */
  lead: string | null;
  /** Who checks it, from its closing `Checked by:` words. Missing on a bullet that doesn't say: the tester's. */
  by?: VerifyBy;
}

/** Who checks a How to verify bullet: the tester in a browser, a test in the suite, or the person in Try it. */
export type VerifyBy = "tester" | "test" | "you";

/** A bullet's last words, such as "Checked by: a test, `src/limits.test.ts`." */
const CHECKED_BY = /\bChecked by:\**\s*(?:the |an? )?(tester|unit test|test|you)\b(?!.*\bChecked by:)/i;

function checkedBy(key: string): VerifyBy | null {
  const who = CHECKED_BY.exec(key)?.[1]?.toLowerCase();
  if (!who) return null;
  return who === "tester" || who === "you" ? who : "test";
}

/** Whether the tester checks the bullet: it says so, or it doesn't say who does. */
export const forTester = (bullet: VerifyBullet): boolean => (bullet.by ?? "tester") === "tester";

const VERIFY_LABEL = /^(?:\*\*How to verify:?\*\*:?|#{2,6}[ \t]+How to verify:?)[ \t]*$/;
const VERIFY_BULLET = /^([-*+]|\d+[.)])[ \t]+/;

/**
 * Reads the How to verify bullets out of the Outcome section's lines: the list items after the label (a bold
 * `**How to verify:**` line or a `##`-`######` heading), up to the first line that is neither a bullet, indented nor
 * blank. `label` and `end` are line indexes into `lines`; `label` is -1 when there is no label.
 */
export function scanHowToVerify(lines: string[]): { label: number; end: number; verify: VerifyBullet[] } {
  const label = lines.findIndex((line) => VERIFY_LABEL.test(line.trim()) && !/^\s/.test(line));
  const items: string[][] = [];
  let end = label === -1 ? 0 : label + 1;
  if (label !== -1) {
    for (; end < lines.length; end++) {
      const line = lines[end] ?? "";
      if (line.trim() === "") {
        if (items.length > 0) items[items.length - 1]?.push(line);
        continue;
      }
      const indented = /^[ \t]/.test(line);
      if (!indented && VERIFY_BULLET.test(line)) items.push([line.replace(VERIFY_BULLET, "")]);
      else if (indented && items.length > 0) items[items.length - 1]?.push(line.replace(/^(?: {1,2}|\t)/, ""));
      else if (indented && VERIFY_BULLET.test(line.trimStart())) items.push([line.trimStart().replace(VERIFY_BULLET, "")]);
      else break;
    }
  }
  const verify = items
    .map((raw): VerifyBullet => {
      const markdown = raw.join("\n").trim();
      const key = raw.map((l) => l.trim()).filter((l) => l !== "").join(" ");
      const bold = /^\*\*(.+?)\*\*/.exec(key);
      const lead = bold ? (bold[1] ?? "").replace(/:\s*$/, "").trim() : null;
      const by = checkedBy(key);
      return { markdown, key, lead, ...(by ? { by } : {}) };
    })
    .filter((bullet) => bullet.key !== "");
  return { label, end, verify };
}

/** The Outcome's How to verify bullets, in order; empty without an Outcome, a label or bullets. */
export function howToVerify(specText: string | null): VerifyBullet[] {
  const section = outcomeSection(specText);
  return section === null ? [] : scanHowToVerify(section.split("\n")).verify;
}
