// A running command's output as whole lines, whatever sizes its chunks come in. What it holds between two chunks is
// bounded: a command that never ends a line can't make the hive hold everything it prints, or read it all again with
// each chunk (docs/changelog/2026-12-23-security-review-fixes.md).

/** The longest line that is held. A longer one is passed on in pieces of this size. */
export const LINE_LIMIT = 64 * 1024;

/** Terminal colour and cursor codes, which a dev server prints even into a pipe, and which the page would show. */
const ANSI = /\u001b\[[0-9;?]*[ -\/]*[@-~]/g;

/**
 * A line as a terminal shows it: a carriage return goes back to the line's start, so what a progress bar wrote last is
 * what's left. Carriage returns at the end only end the line.
 */
function shown(line: string): string {
  const text = line.replace(/\r+$/, "");
  return text.slice(text.lastIndexOf("\r") + 1);
}

/** Splits a stream into lines. One per stream: two streams that share one would mix their unfinished lines. */
export class LineSplitter {
  private partial = "";

  /** The lines this chunk finished, without colours. */
  push(chunk: string): string[] {
    const parts = (this.partial + chunk).replace(ANSI, "").split("\n");
    let rest = parts.pop() ?? "";
    const lines = parts.map(shown);
    // A progress bar rewrites one line for minutes: only what it wrote last is held. A carriage return at the end may
    // be the first half of a line's end, so it stays.
    if (rest.includes("\r")) rest = shown(rest) + (rest.endsWith("\r") ? "\r" : "");
    while (rest.length > LINE_LIMIT) {
      lines.push(rest.slice(0, LINE_LIMIT));
      rest = rest.slice(LINE_LIMIT);
    }
    this.partial = rest;
    return lines;
  }

  /** What came after the last line's end, once the stream has ended: no line, or one. */
  end(): string[] {
    const rest = shown(this.partial);
    this.partial = "";
    return rest ? [rest] : [];
  }
}
