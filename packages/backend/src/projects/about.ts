// What a project is, in its own words, for its page (docs/changelog/2027-01-02-project-page.md): the first paragraph of
// prose in the repo's concept or README, cut to a short brief. Plain code reads it, with no Claude session.
import { open, realpath } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";

/** Where a repo says what it is, best first. */
export const ABOUT_FILES = ["docs/CONCEPT.md", "CONCEPT.md", "README.md"];
/** The brief ends at the last whole sentence inside this many characters. */
export const ABOUT_LENGTH = 300;
/** Only a document's start is read, and only a paragraph's: what a project is stands at the top, and a file may be huge. */
const READ_BYTES = 64 * 1024;
const PARAGRAPH_LENGTH = 4_000;

/** A line that is no prose: a heading, a rule, a list item, a table row, a picture, or HTML. */
const NOT_PROSE = /^(#{1,6}\s|[-*_]{3,}$|[-*+]\s|\d+[.)]\s|\||!\[|\[!\[|<)/;
/** A line that ends the paragraph over it, with no empty line between them, as Markdown has it. */
const ENDS_PROSE = /^(#{1,6}\s|[-*_]{3,}$|[-*+]\s|1[.)]\s|\||\[?!\[|<|$)/;
/**
 * A paragraph about the document and not the project: "**Doc contract.** …", "Status: …", "Draft, last revised …". A
 * project may start with the same words, "Status pages for …" or "**flux**: prints …", so a label needs its mark after it.
 */
const ABOUT_THE_DOCUMENT = new RegExp(
  [
    /\*\*[^*\s]+( [^*\s]+)?\.\*\*\s/,
    /\*\*(doc contract|draft|status|version|date|(last )?updated|last revised|authors?|owners?|reviewers?|audience|scope|notes?|source of truth)(:\*\*|\*\*:)/,
    /(draft|status|version|date)(\s*[,.:;–—]|\s-|\s+v?\d|$)/,
    /(updated|last (revised|updated))\b/,
    /[\w ]{1,40}:\s*[[`]/,
  ].map((one) => `^${one.source}`).join("|"),
  "i",
);

/** Markdown's marks out, its words kept: links, emphasis and code. */
const plain = (text: string) =>
  text
    .replace(/!\[[^[\]]*\]\([^()]*\)/g, "")
    .replace(/\[([^[\]]*)\]\([^()]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(“"])[*_]([^*_]+)[*_](?=$|[\s.,;:!?)”"])/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** A row of links, such as a README's "[Website](…) • [Docs](…)" or its languages: a word at most stands outside them. */
function onlyLinks(paragraph: string): boolean {
  let links = 0;
  const rest = paragraph.replace(/!?\[[^[\]]*\]\([^()]*\)/g, () => {
    links++;
    return " ";
  });
  return links > 1 && (rest.replace(/&\w+;/g, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length < 2;
}

/** Between two sentences: not after an abbreviation, which a name may follow ("e.g. Zebra"). */
const SENTENCE_END = /(?<=[.!?][)”"]?)(?<!\b(?:e\.g|i\.e|etc|vs|cf|incl|approx|Dr|Mr|Mrs|Ms|St)\.)\s+(?=[“"(]?\p{Lu})/u;

/** The text's first whole sentences inside `ABOUT_LENGTH`; a first sentence longer than that ends at a word, with "…". */
function shorten(text: string): string {
  let brief = "";
  for (const sentence of text.split(SENTENCE_END)) {
    const longer = brief ? `${brief} ${sentence}` : sentence;
    if (longer.length > ABOUT_LENGTH) break;
    brief = longer;
  }
  if (brief) return brief;
  const cut = text.slice(0, ABOUT_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" ") || undefined).replace(/[\s,;:.]+$/, "")}…`;
}

/** The text without its HTML comments; one that never ends takes the rest with it. */
function withoutComments(text: string): string {
  let kept = "";
  let from = 0;
  for (;;) {
    const start = text.indexOf("<!--", from);
    if (start === -1) return kept + text.slice(from);
    kept += text.slice(from, start);
    const end = text.indexOf("-->", start + 4);
    if (end === -1) return kept;
    from = end + 3;
  }
}

/** The text without its fenced code, a line at a time; a fence that never closes takes the rest with it. */
function withoutCode(text: string): string {
  let fence: string | null = null;
  return text.split("\n").filter((line) => {
    const mark = /^(```|~~~)/.exec(line)?.[1];
    if (fence === null) {
      if (!mark) return true;
      fence = mark;
    } else if (mark === fence) {
      fence = null;
    }
    return false;
  }).join("\n");
}

/** The first paragraph that says what the project is, as plain words; null for a document without one. */
export function aboutFrom(markdown: string): string | null {
  const text = markdown.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const body = withoutCode(withoutComments(text)).replace(/^[ \t]+$/gm, "");
  for (const block of body.split(/\n{2,}/)) {
    const lines = block.split("\n").map((line) => line.replace(/^\s*>\s?/, "").trim());
    // A heading, also one underlined with = or -, or a line of badges may stand right over the text, with no empty line
    // between them.
    let first = 0;
    for (; first < lines.length; first++) {
      if (/^(=+|-{2,})$/.test(lines[first + 1] ?? "")) first++;
      else if (!/^(#{1,6}\s|\[?!\[|$)/.test(lines[first]!)) break;
    }
    if (first >= lines.length || NOT_PROSE.test(lines[first]!)) continue;
    const end = lines.findIndex((line, at) => at > first && ENDS_PROSE.test(line));
    const paragraph = lines.slice(first, end === -1 ? undefined : end).join(" ").slice(0, PARAGRAPH_LENGTH);
    if (ABOUT_THE_DOCUMENT.test(paragraph) || onlyLinks(paragraph)) continue;
    const words = plain(paragraph);
    // A line of badges or one link alone leaves a word or two.
    if (words.split(" ").length >= 4) return shorten(words);
  }
  return null;
}

/** The start of a document in the checkout; null for none, for no plain file, and for a link that leads out of it. */
async function startOf(root: string, file: string): Promise<string | null> {
  try {
    const target = await realpath(join(root, file));
    const inside = relative(await realpath(root), target);
    if (inside.startsWith("..") || isAbsolute(inside)) return null;
    const handle = await open(target, "r");
    try {
      if (!(await handle.stat()).isFile()) return null;
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(READ_BYTES), 0, READ_BYTES, 0);
      return buffer.toString("utf8", 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

/** The project's brief from its checkout at `path`; null when no document there says what it is. */
export async function readAbout(path: string): Promise<string | null> {
  for (const file of ABOUT_FILES) {
    const text = await startOf(path, file);
    const about = text === null ? null : aboutFrom(text);
    if (about) return about;
  }
  return null;
}
