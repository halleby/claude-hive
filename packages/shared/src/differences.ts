// The spec's differences from the brief (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md). The spec
// writer writes `## Differences from the brief` right after `## The result`, in the fixed form `roles/spec-writer.md`
// gives. The section is part of the spec, so the review gate's hash covers it. Review & sign off and Send & sign off
// read it before they sign off by themselves, and the card page, Home and History show it.
import { specChapters } from "./specChapters";

/** One point the brief settled that the spec decides differently. */
export interface BriefDifference {
  /** The brief's part, from the item's bold lead: "Out of scope", "What done looks like". */
  part: string;
  /** What the brief said, on one line. */
  brief: string;
  /** What the spec decides, on one line. */
  spec: string;
  /** Where the person asked for it or chose it after the brief; null when it isn't settled. */
  settled: string | null;
  /** The spec writer's reason; null when the item has none. */
  why: string | null;
}

/** `briefDifferences()`'s parse: the items, none for `None.`, or why the section doesn't read. */
export type BriefDifferences = { items: BriefDifference[] } | { error: string };

/** The heading `briefDifferences()` reads. */
export const DIFFERENCES_HEADING = "Differences from the brief";

/** The error for a spec with no section at all: a look-back draws no differences for it. */
export const NO_DIFFERENCES = `The spec has no \`## ${DIFFERENCES_HEADING}\` section.`;

const ITEM = /^[-*+][ \t]+\*\*(.+?)\*\*:?[ \t]*$/;
const SUB_BULLET = /^[-*+][ \t]+(.*)$/;
const LABEL = /^\*{0,2}(brief|spec|settled|why)\*{0,2}:\*{0,2}[ \t]*(.*)$/i;
const NONE = /^none\.?$/i;

type Label = "brief" | "spec" | "settled" | "why";

/** An indented line's depth, a tab as four spaces. */
const indentOf = (line: string): number => (/^[ \t]*/.exec(line)?.[0] ?? "").replace(/\t/g, "    ").length;

/** A line as an error quotes it: trimmed, and cut at 60 characters. */
const quoted = (line: string): string => {
  const said = line.trim();
  return `“${said.length > 60 ? `${said.slice(0, 59)}…` : said}”`;
};

/**
 * The spec's `## Differences from the brief`, or why it doesn't read. Each item is an unindented `- **<part>**` bullet,
 * with the sub-bullets `Brief:`, `Spec:`, and `Settled:` or `Why:`. A line indented deeper than its sub-bullet
 * continues it, joined with one space. A section of only `None.` gives no items. It fails closed: no section, an empty
 * one, an item without `Brief:` or `Spec:`, and any other text each give a one-sentence error. An item with no
 * `Settled:` isn't settled; a missing `Why:` is no error.
 */
export function briefDifferences(specText: string | null): BriefDifferences {
  const section = specText === null ? undefined : specChapters(specText, [DIFFERENCES_HEADING])[0];
  if (section === undefined) return { error: NO_DIFFERENCES };
  const lines = section.split("\n").slice(1).filter((line) => line.trim() !== "");
  if (lines.length === 0) return { error: `The spec's \`## ${DIFFERENCES_HEADING}\` is empty.` };
  if (lines.length === 1 && NONE.test(lines[0]!.trim())) return { items: [] };

  const items: { part: string; fields: Map<Label, string[]> }[] = [];
  // The sub-bullet that indented lines continue, and the depth of its marker.
  let open: { parts: string[]; indent: number } | null = null;
  for (const line of lines) {
    const indent = indentOf(line);
    if (indent === 0) {
      const item = ITEM.exec(line);
      if (!item) return { error: `\`## ${DIFFERENCES_HEADING}\` has a line that isn't a difference: ${quoted(line)}.` };
      items.push({ part: (item[1] ?? "").replace(/:$/, "").trim(), fields: new Map() });
      open = null;
      continue;
    }
    const item = items.at(-1);
    const sub = SUB_BULLET.exec(line.trim());
    const label = sub ? LABEL.exec((sub[1] ?? "").trim()) : null;
    if (item && label) {
      const name = (label[1] ?? "").toLowerCase() as Label;
      if (item.fields.has(name)) return { error: `The difference “${item.part}” has two \`${capital(name)}:\` lines.` };
      const parts = [label[2] ?? ""];
      item.fields.set(name, parts);
      open = { parts, indent };
      continue;
    }
    if (item && open && indent > open.indent) {
      open.parts.push(line);
      continue;
    }
    return { error: `\`## ${DIFFERENCES_HEADING}\` has a line that isn't a difference: ${quoted(line)}.` };
  }

  const parsed: BriefDifference[] = [];
  for (const { part, fields } of items) {
    const text = (name: Label): string | null => {
      const parts = fields.get(name);
      return parts ? parts.map((p) => p.trim()).filter((p) => p !== "").join(" ") : null;
    };
    for (const name of ["brief", "spec"] as const) {
      if (!fields.has(name)) return { error: `The difference “${part}” has no \`${capital(name)}:\` line.` };
    }
    for (const name of ["brief", "spec", "settled", "why"] as const) {
      if (text(name) === "") return { error: `The difference “${part}” has an empty \`${capital(name)}:\` line.` };
    }
    parsed.push({ part, brief: text("brief")!, spec: text("spec")!, settled: text("settled"), why: text("why") });
  }
  return { items: parsed };
}

const capital = (name: Label): string => name[0]!.toUpperCase() + name.slice(1);

/** How many of the parse's differences aren't settled, or its error. */
export function notSettled(parsed: BriefDifferences): number | { error: string } {
  return "error" in parsed ? parsed : parsed.items.filter((item) => item.settled === null).length;
}

/** How many of the spec's differences from the brief aren't settled, or why the section doesn't read. */
export function openDifferences(specText: string | null): number | { error: string } {
  return notSettled(briefDifferences(specText));
}
