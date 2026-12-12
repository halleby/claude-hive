// The line the hive records in the repo when a step outside the repo is done, and the file with it added
// (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md, The line). Text only: no git here.

/** The section the hive writes under, one bullet per done run. */
export const STEPS_RUN_HEADING = "## Steps run";

/** What a run done by Mark it done says in its line. */
export const MARKED_DONE_SAID = "Marked done by you. No read-back ran.";

/** One line: line breaks and runs of spaces become one space. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** What the verifier's `found` says in the line: its first line, or "found." when it reported none. */
export function verifierSaid(found: string[]): string {
  const first = found[0] === undefined ? "" : oneLine(found[0]);
  return first === "" ? "Verifier: found." : `Verifier: ${first}`;
}

/** The time in UTC, to the minute: `2026-12-11 14:03`. A time that doesn't read stays as it was said. */
function utcMinute(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? oneLine(at) : date.toISOString().slice(0, 16).replace("T", " ");
}

/**
 * A link without its query string, fragment and user part (`user:token@`), since the line is pushed; `no link` for
 * none. A link that isn't an address stays as it was said.
 */
function linkPart(link: string | null): string {
  const said = link === null ? "" : oneLine(link.split(/[?#]/)[0] ?? "").replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1");
  return said === "" ? "no link" : said;
}

/** `- <YYYY-MM-DD HH:MM> UTC · <step> · <link> · <said>`, each part on one line. */
export function recordLine(input: { at: string; step: string; link: string | null; said: string }): string {
  return `- ${utcMinute(input.at)} UTC · ${oneLine(input.step)} · ${linkPart(input.link)} · ${oneLine(input.said)}`;
}

interface Line {
  /** The line without its ending. */
  text: string;
  /** Where the line ends, after its line ending; the file's length for a last line with none. */
  end: number;
  /** The line has a line ending. */
  ended: boolean;
}

function linesOf(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start < text.length) {
    const nl = text.indexOf("\n", start);
    const stop = nl === -1 ? text.length : nl + 1;
    lines.push({ text: text.slice(start, nl === -1 ? text.length : nl).replace(/\r$/, ""), end: stop, ended: nl !== -1 });
    start = stop;
  }
  return lines;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const STEPS_RUN = /^ {0,3}##[ \t]+steps run[ \t]*#*[ \t]*$/i;
const TOP_HEADING = /^ {0,3}#{1,2}([ \t]|$)/;

/** Whether each line sits inside a fenced code block, where a heading isn't one. */
function fenced(lines: Line[]): boolean[] {
  let inside = false;
  return lines.map((line) => {
    if (FENCE.test(line.text)) {
      inside = !inside;
      return true;
    }
    return inside;
  });
}

const insertAt = (text: string, at: number, added: string) => text.slice(0, at) + added + text.slice(at);

/**
 * The file with the line added under `## Steps run`. No file: a new one with the card's title. A file with the section:
 * after the section's last non-blank line, where the section ends at the next `#` or `##` heading or the file's end.
 * Any other file: the section at its end. Nothing else in the file changes, and the line takes the file's line ending.
 */
export function withRecordLine(text: string | null, line: string, title: string): string {
  if (text === null) return `# ${oneLine(title)}\n\n${STEPS_RUN_HEADING}\n\n${line}\n`;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = linesOf(text);
  const inFence = fenced(lines);
  const heading = lines.findIndex((l, i) => !inFence[i] && STEPS_RUN.test(l.text));
  if (heading !== -1) {
    let end = lines.length;
    for (let i = heading + 1; i < lines.length; i++) {
      if (!inFence[i] && TOP_HEADING.test(lines[i]!.text)) {
        end = i;
        break;
      }
    }
    let last = heading;
    for (let i = heading + 1; i < end; i++) if (lines[i]!.text.trim() !== "") last = i;
    const after = lines[last]!;
    // Under a bare heading, a blank line first, as the hive writes the section.
    const added = last === heading ? `${eol}${line}${eol}` : `${line}${eol}`;
    return insertAt(text, after.end, after.ended ? added : `${eol}${added.replace(new RegExp(`${eol}$`), "")}`);
  }
  let last = -1;
  for (let i = 0; i < lines.length; i++) if (lines[i]!.text.trim() !== "") last = i;
  const section = `${STEPS_RUN_HEADING}${eol}${eol}${line}${eol}`;
  if (last === -1) return section;
  const kept = text.slice(0, lines[last]!.end);
  return `${kept}${lines[last]!.ended ? "" : eol}${eol}${section}`;
}

/** Whether the file already holds this exact line, so a record that ran before makes no second one. */
export function hasRecordLine(text: string | null, line: string): boolean {
  return text !== null && linesOf(text).some((l) => l.text.trimEnd() === line);
}
