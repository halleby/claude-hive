// A card's result and its steps outside the repo (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md).
// The spec's `## The result` section, in the fixed form `roles/spec-writer.md` gives, read beside `howToVerify()`.
// Sign-off, and each spec keeper or amendment commit, store the parse as `Card.result`; every later lane reads that.
import { specChapters } from "./specChapters";

/** When a step outside the repo runs: at your yes, in Build, or after the landing. */
export type StepWhen = "yes" | "build" | "after";

/** One step outside the repo, as the spec names it. */
export interface ResultStep {
  /** The name on one line: `Card.stepRuns` is keyed by it, as `Card.ticks` is by a bullet's one-line text. */
  key: string;
  /** The step's name, as written, on one line. */
  name: string;
  when: StepWhen;
  /** What the read-back looks for, in the spec's words. */
  readBack: string;
}

/** What the card delivers, where it goes, and each step outside the repo: `resultOf()`'s parse, stored on the card. */
export interface CardResult {
  what: string;
  goesTo: string;
  steps: ResultStep[];
  /** The `.md` file in the repo where the hive records each done step's line; absent: the spec itself. */
  recordedIn?: string;
}

/**
 * The result as the product owner's brief carries it, through `write_brief`: the same facts the spec writer turns into
 * the spec's section, without the read-back words.
 */
export interface BriefResult {
  what: string;
  goesTo: string;
  steps: { name: string; when: StepWhen }[];
}

/** The flag line each `when` is written as. A step with no flag line the parser knows waits for your yes. */
export const STEP_FLAG: Record<StepWhen, string> = {
  yes: "Waits for your yes.",
  build: "Runs in Build.",
  after: "Runs after the landing.",
};

/** The heading `resultOf()` reads. */
export const RESULT_HEADING = "The result";

const FIELD = /^\*\*(what|goes to|steps outside the repo|recorded in):?\*\*:?[ \t]*(.*)$/i;
const BULLET = /^[-*+][ \t]+/;
const NUMBERED = /^\d+[.)][ \t]+/;
const READ_BACK = /^\*{0,2}read[ -]?back:?\*{0,2}:?[ \t]*(.*)$/i;

/** One line, without Markdown's hard wraps: each piece trimmed and joined with a single space. */
const oneLine = (parts: string[]): string => parts.map((p) => p.trim()).filter((p) => p !== "").join(" ");

/** The flag a sub-bullet names, or null when the line isn't one of the three. Case and the full stop don't matter. */
function flagOf(line: string): StepWhen | null {
  const said = line.replace(/\*/g, "").trim().replace(/[.!]+$/, "").toLowerCase();
  for (const when of ["yes", "build", "after"] as const) {
    if (said === STEP_FLAG[when].replace(/\.$/, "").toLowerCase()) return when;
  }
  return null;
}

/** Sign-off's words for a `**Recorded in:**` that isn't one `.md` file in the repo. */
export const RECORDED_IN_ERROR =
  "**Recorded in:** must be one `.md` file in the repo, such as `docs/changelog/2026-12-12-review-page.md`.";

/**
 * The path a `**Recorded in:**` names, or null when it isn't one `.md` file in the repo: no space, no `..` or other
 * part that starts with a dot, no drive, no leading `/` and no address. Backticks and one closing full stop are dropped.
 */
export function recordedInPath(said: string): string | null {
  const path = said.trim().replace(/\.$/, "").trim().replace(/^`(.*)`$/, "$1").trim();
  if (path === "" || /\s/.test(path) || path.includes("://") || path.includes("\\")) return null;
  if (path.startsWith("/") || /^[a-z]:/i.test(path)) return null;
  if (path.split("/").some((part) => part === "" || part.startsWith("."))) return null;
  return /\.md$/i.test(path) ? path : null;
}

/** An indented line's depth, a tab as four spaces. */
const indentOf = (line: string): number => (/^[ \t]*/.exec(line)?.[0] ?? "").replace(/\t/g, "    ").length;

/**
 * The spec's `## The result`, or why it doesn't read. The section holds three top-level bullets: `**What:**`,
 * `**Goes to:**` and `**Steps outside the repo:**`, the last either `none.` or followed by a numbered list. Each step's
 * first lines are its name, and its sub-bullets hold one flag line ("Waits for your yes.", "Runs in Build." or "Runs
 * after the landing.") and a `Read back:` line. It fails closed: a step with no known flag waits for your yes. An
 * optional fourth bullet, `**Recorded in:**`, names the `.md` file where the hive records each done step's line.
 */
export function resultOf(specText: string | null): CardResult | { error: string } {
  const section = specText === null ? undefined : specChapters(specText, [RESULT_HEADING])[0];
  if (section === undefined) return { error: "The spec has no `## The result` section." };
  const lines = section.split("\n").slice(1);

  // The top-level bullets, each with the lines under it.
  const fields = new Map<string, { first: string; under: string[] }>();
  let current: { first: string; under: string[] } | null = null;
  let fence = false;
  for (const line of lines) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) fence = !fence;
    if (fence) continue;
    if (line.trim() === "") {
      current?.under.push("");
      continue;
    }
    if (!/^[ \t]/.test(line) && BULLET.test(line)) {
      const field = FIELD.exec(line.replace(BULLET, "").trim());
      if (field) {
        const name = (field[1] ?? "").toLowerCase();
        if (fields.has(name)) return { error: `The result names **${field[1]}** twice.` };
        current = { first: field[2] ?? "", under: [] };
        fields.set(name, current);
      } else {
        current = null;
      }
      continue;
    }
    if (/^[ \t]/.test(line)) current?.under.push(line);
    else current = null;
  }

  const what = fields.get("what");
  const goesTo = fields.get("goes to");
  const steps = fields.get("steps outside the repo");
  if (!what) return { error: "The result has no `**What:**` line." };
  if (!goesTo) return { error: "The result has no `**Goes to:**` line." };
  if (!steps) return { error: "The result has no `**Steps outside the repo:**` line." };
  // A field's text may wrap onto indented lines, which aren't list items.
  const fieldText = (f: { first: string; under: string[] }) =>
    oneLine([f.first, ...f.under.filter((l) => !BULLET.test(l.trim()) && !NUMBERED.test(l.trim()))]);
  const whatText = fieldText(what);
  const goesToText = fieldText(goesTo);
  if (whatText === "") return { error: "The result's **What:** is empty." };
  if (goesToText === "") return { error: "The result's **Goes to:** is empty." };
  // Set only when the bullet is there, so a spec without it parses as before.
  const recorded = fields.get("recorded in");
  let extra: { recordedIn?: string } = {};
  if (recorded) {
    const path = recordedInPath(fieldText(recorded));
    if (path === null) return { error: RECORDED_IN_ERROR };
    extra = { recordedIn: path };
  }

  const stepsSaid = steps.first.trim().replace(/[.!]+$/, "").toLowerCase();
  const listed = steps.under.filter((l) => l.trim() !== "");
  if (stepsSaid === "none") {
    if (listed.some((l) => NUMBERED.test(l.trim()))) return { error: "The result says **Steps outside the repo:** none, and lists steps." };
    return { what: whatText, goesTo: goesToText, steps: [], ...extra };
  }
  if (stepsSaid !== "") return { error: "**Steps outside the repo:** is followed by words. Write `none.`, or list the steps under it, numbered." };

  // Each numbered item is a step: its first lines are the name, its bullets the flag and the read-back.
  const items: { name: string[]; subs: string[][]; depth: number }[] = [];
  for (const line of listed) {
    const trimmed = line.trim();
    const depth = indentOf(line);
    const last = items[items.length - 1];
    if (NUMBERED.test(trimmed) && (!last || depth <= last.depth)) {
      items.push({ name: [trimmed.replace(NUMBERED, "")], subs: [], depth });
      continue;
    }
    if (!last) return { error: "**Steps outside the repo:** lists no numbered steps. Write `none.` when there are none." };
    if (BULLET.test(trimmed)) last.subs.push([trimmed.replace(BULLET, "")]);
    else if (last.subs.length > 0) last.subs[last.subs.length - 1]?.push(trimmed);
    else last.name.push(trimmed);
  }
  if (items.length === 0) return { error: "**Steps outside the repo:** lists no numbered steps. Write `none.` when there are none." };

  const parsed: ResultStep[] = [];
  for (const [i, item] of items.entries()) {
    // One full stop at the end of the name's line is the list's, not the name's: the hive quotes the name in a sentence.
    const name = oneLine(item.name).replace(/(?<!\.)\.$/, "");
    if (name === "") return { error: `Step ${i + 1} has no name.` };
    let when: StepWhen | null = null;
    let readBack: string | null = null;
    for (const sub of item.subs) {
      const text = oneLine(sub);
      const flag = flagOf(text);
      if (flag && when === null) {
        when = flag;
        continue;
      }
      const back = READ_BACK.exec(text);
      if (back && readBack === null) readBack = (back[1] ?? "").trim();
    }
    if (!readBack) return { error: `Step ${i + 1}, “${name}”, has no \`Read back:\` line.` };
    if (parsed.some((s) => s.key === name)) return { error: `Two steps are named “${name}”.` };
    parsed.push({ key: name, name, when: when ?? "yes", readBack });
  }
  return { what: whatText, goesTo: goesToText, steps: parsed, ...extra };
}

/** `resultOf()`'s answer is a parse, not an error. */
export function isCardResult(parsed: CardResult | { error: string }): parsed is CardResult {
  return !("error" in parsed);
}

/** The first https or http address in a Goes to, or null. */
export function goesToLink(goesTo: string): string | null {
  return /https?:\/\/[^\s<>()`"'·]+/i.exec(goesTo)?.[0]?.replace(/[.,;:]+$/, "") ?? null;
}

/**
 * The repo path a Goes to names, or null: one word with a `/` or a file extension, maybe in backticks, and no address.
 * The page picks the destination's icon from this shape, and the result route serves it when it's a file in the worktree.
 */
export function goesToPath(goesTo: string): string | null {
  if (goesToLink(goesTo)) return null;
  const said = goesTo.trim().replace(/^`(.*)`$/, "$1").replace(/[.]$/, "").trim();
  if (said === "" || /\s/.test(said) || said.includes("://") || said.startsWith("/") || /^[a-z]:/i.test(said)) return null;
  if (said.split("/").some((part) => part === "..")) return null;
  return said.includes("/") || /\.[a-z0-9]{1,8}$/i.test(said) ? said : null;
}

/** Where a result goes, by its shape: a link, a path in the repo, or words. Never by its kind. */
export function goesToShape(goesTo: string): "link" | "path" | "words" {
  if (goesToLink(goesTo)) return "link";
  return goesToPath(goesTo) ? "path" : "words";
}

// ---------- Per-step runs ----------

/** `ran` ran in Build and wasn't read back yet; `running`, `reading`, `done` or `failed`. Null: not run. */
export type StepState = "ran" | "running" | "reading" | "done" | "failed";

/** Who read a step back, or `you` for Mark it done. */
export type StepReader = "verifier" | "reviewer" | "you";

/**
 * The line the hive records in the repo for a run done through the verifier or Mark it done
 * (docs/specs/2026-12-12-hive-records-each-step-s-result-in-the-r.md). `owed` until the commit is in, then `done`, or
 * `failed` with git's reason; Retry and a restart write the same `line` again.
 */
export interface StepRecord {
  state: "owed" | "done" | "failed";
  /** The repo file the line goes in: the result's `recordedIn`, or the spec. */
  path: string;
  line: string;
  /** The commit that put the line in; null until `done`, and when the line was there already. */
  commit: string | null;
  /** Why it failed; null unless `failed`. */
  reason: string | null;
}

/** One step's run, as `Card.stepRuns` keeps it by the step's key. */
export interface StepRun {
  /** Null while it hasn't run: the developer only prepared it. */
  state: StepState | null;
  /** The prepared output's path in the worktree, from the developer's report; null for one whose output is the branch. */
  prepared: string | null;
  /** What the run did, in its own words; null until it ran. */
  ran: string | null;
  /** Where the result is now; null until it ran, or when it said none. */
  link: string | null;
  /** What the read-back found, one line each; empty until it's read back. */
  found: string[];
  readBy: StepReader | null;
  /** Why it failed; null unless `failed`. */
  reason: string | null;
  /** When the run last changed (ISO time). */
  at: string;
  /** The prepared file's blob, or the branch's tree when `prepared` is null, when it ran; null until it ran. */
  base: string | null;
  /** The line recorded in the repo for this run; absent for a run read back by the reviewer, or from before records. */
  record?: StepRecord;
  /**
   * The Check rounds that found this `build` step failed since the reviewer last read it back or you last answered its
   * question (docs/specs/2026-12-16-step-read-backs-only-you-can-fix-come-to.md). Absent reads as 0.
   */
  checkFails?: number;
}

/** A step as the page shows it: the spec's step, its run, and whether it's still owed. */
export interface ResultStepView extends ResultStep {
  run: StepRun | null;
  /** Its run isn't done: a run that only `ran` is done on a card whose route leaves out Check. */
  owed: boolean;
}

/** A prepared output the page can show: a `.md` file's text comes inline, an `.html` file opens through the result route. */
export interface ResultOutput {
  /** Relative to the worktree. */
  path: string;
  /** The step it was prepared for, by key; null for the Goes to file. */
  step: string | null;
  /** Its size in bytes; null when the file isn't there. */
  size: number | null;
  /** A `.md` file's text, up to 200 kB; null for any other file. */
  markdown: string | null;
}

/** `CardDetail.result`: `Card.result` joined with its runs, for the page. Null for a card signed off before results. */
export interface CardResultView {
  what: string;
  goesTo: string;
  steps: ResultStepView[];
  outputs: ResultOutput[];
  /** The card landed while a step was still owed; its worktree stays at the landed commit. */
  landed: boolean;
}

/** What `CardSummary.owed` and a Home entry name: a step still owed. */
export interface OwedStep {
  name: string;
  when: StepWhen;
  state: StepState | null;
}

/** `ForYouItem.result`: the open entry's panel in Try it and Ship. */
export interface ForYouResult {
  what: string;
  goesTo: string;
  /** The first owed step's prepared path, or the Goes to file; null when there's none. */
  prepared: string | null;
  owed: OwedStep | null;
}

/**
 * Whether a step is still owed: its run isn't `done`. A run that `ran` in Build counts as done only on a card whose
 * route leaves out Check, which never reads it back.
 */
export function stepOwed(run: StepRun | null | undefined, checkLeftOut: boolean): boolean {
  if (!run) return true;
  if (run.state === "done") return false;
  return !(run.state === "ran" && checkLeftOut);
}

/** Every step still owed, in the spec's order. */
export function owedSteps(
  result: CardResult | null | undefined, runs: Record<string, StepRun> | null | undefined, checkLeftOut: boolean,
): ResultStep[] {
  return (result?.steps ?? []).filter((step) => stepOwed(runs?.[step.key], checkLeftOut));
}

/**
 * The step Run the step and Mark it done act on: the first step still owed, in the spec's order. Before the landing it
 * skips a step that runs after the landing, unless only those are left: then it is the first of them, and Run the step
 * is greyed until the landing.
 */
export function nextStep(
  result: CardResult | null | undefined, runs: Record<string, StepRun> | null | undefined, checkLeftOut: boolean,
  landed: boolean,
): ResultStep | null {
  const owed = owedSteps(result, runs, checkLeftOut);
  if (landed) return owed[0] ?? null;
  return owed.find((step) => step.when !== "after") ?? owed[0] ?? null;
}
