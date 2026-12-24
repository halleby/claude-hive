// A project's cards as text, for a session to read: list_cards and read_card, for a project chat and for a card's own
// sessions (docs/changelog/2026-12-23-project-chat-starts-and-edits-ideas.md,
// docs/changelog/2026-12-23-project-chat-reads-cards.md, docs/changelog/2026-12-24-hive-list-and-hive-read.md). It only reads: no row, note or event is written.
import { join } from "node:path";
import {
  imagesAsWords, LANES, routeSkip, stepOwed, type CardState, type ChainEntry, type CheckRound, type Lane, type StepRun, type WaitLink,
} from "@hive/shared";
import { testerOf, type CardRow, type HiveDb } from "../db";
import { HttpError } from "../hive";
import { readSpec } from "../spec";

/**
 * The most characters a read sends whole. Past it, the spec's text gives way to a summary. About 15,000 tokens, under
 * the most Claude Code takes from one tool call by default.
 */
export const READ_LIMIT = 60_000;

export interface CardReadsDeps {
  db: HiveDb;
  /** The card is on its way out: no list or read shows it. */
  isDeleting(cardId: string): boolean;
  /** What a card waits for, as the page sees it. */
  waitLinks(card: CardRow): WaitLink[];
  /** The ideas that wait for a card, directly or through others. */
  waitedBy(cardId: string): ChainEntry[];
  /** The card's state as its tile shows it. */
  state(card: CardRow): CardState;
  /** A landed card's spec at its landed commit, or why it can't be read. */
  landedSpec(card: CardRow): Promise<{ text: string } | { error: string }>;
  /** The copy of the spec Drop stored, or null when there was none. */
  droppedSpec(card: CardRow): string | null;
  /** A summary of a spec too long to send whole; throws why there is none, as a sentence. */
  summarize(card: CardRow, text: string): Promise<string>;
}

/** Who reads the list: a chat marks the cards made from it, and a card's own session marks its card. */
export type ReadFrom = { chatId: string } | { cardId: string };

/** A lane's name as the board shows it. */
export const laneName = (lane: Lane): string => LANES.find((l) => l.id === lane)?.name ?? lane;

/** What a card waits for, in words, with the ids another call needs. */
const waitWords = (links: readonly WaitLink[]): string =>
  links.map((link) => `${link.id} “${link.title ?? "a card that's gone"}”${link.lane ? ` (${laneName(link.lane)})` : ""}`).join(", ");

/** The day of a stored time, in this computer's own time zone: YYYY-MM-DD. */
const dayOf = (at: string): string => new Date(at).toLocaleDateString("sv-SE");

const section = (title: string, ...lines: string[]): string => `## ${title}\n${lines.join("\n")}`;
const list = (items: readonly string[]): string => (items.length === 0 ? "(none)" : `\n${items.map((item) => `  - ${item}`).join("\n")}`);

const STATE_WORDS: Record<CardState, string> = {
  working: "working", "needs-you": "needs the person", stopped: "stopped", paused: "paused",
};
const STEP_WHEN = { yes: "waits for the person's yes", build: "runs in Build", after: "runs after the landing" } as const;

export class CardReads {
  constructor(private readonly deps: CardReadsDeps) {}

  /** The project's cards in board lane order, Done last, and oldest first within a lane. */
  projectCards(projectId: string): CardRow[] {
    const order = new Map(LANES.map((lane, i) => [lane.id, i]));
    return this.deps.db.listCards()
      .filter((card) => card.projectId === projectId && !this.deps.isDeleting(card.id))
      // The sort is stable, so a lane keeps listCards' oldest first.
      .sort((a, b) => order.get(a.lane)! - order.get(b.lane)!);
  }

  /**
   * list_cards: one line per card. An idea the asking chat made, still in Ideas, comes with its text as it is now, so an
   * edit starts from what you changed on the Ideas page.
   */
  cardList(projectId: string, from: ReadFrom): string {
    const cards = this.projectCards(projectId);
    if (cards.length === 0) return "The project has no cards.";
    const chatId = "chatId" in from ? from.chatId : null;
    const marker = chatId !== null ? "from this chat" : "this card";
    const marked = (card: CardRow) => ("chatId" in from ? card.chatId === from.chatId : card.id === from.cardId);
    const lines = cards.map((card) => {
      const links = this.deps.waitLinks(card);
      const ended = this.ended(card);
      const line = [
        `- ${card.id}`, `“${card.title}”`, laneName(card.lane),
        ...(marked(card) ? [marker] : []),
        ...(links.length > 0 ? [`${card.lane === "ideas" ? "waits" : "waited"} for ${waitWords(links)}`] : []),
        ...(ended ? [ended] : []),
      ].join(" · ");
      if (chatId === null || card.chatId !== chatId || card.lane !== "ideas") return line;
      return `${line}\n  Text: ${imagesAsWords(card.ideaText).replace(/\n/g, "\n  ")}`;
    });
    return [
      `The project's cards, in board order, Done last: id · title · lane · ${marker} · what it waits for · the day it ` +
        "landed or was dropped. No idea can wait for a card in Done. read_card reads any of them.",
      ...lines,
    ].join("\n");
  }

  /** "landed 2026-12-23" or "dropped 2026-12-23"; null for a card that has done neither. */
  private ended(card: CardRow): string | null {
    if (!card.dropped && !card.landed) return null;
    const at = this.endedAt(card);
    return `${card.dropped ? "dropped" : "landed"}${at ? ` ${dayOf(at)}` : ""}`;
  }

  /** When a card landed or was dropped (ISO); null for one that has done neither, or whose landing has no event. */
  endedAt(card: CardRow): string | null {
    if (card.dropped) return card.dropped.at;
    return card.landed ? (this.deps.db.eventsOf(card.id, ["landed"]).at(-1)?.at ?? null) : null;
  }

  /**
   * read_card: one card of the project as text, its sections in a fixed order with the spec last. A section with nothing
   * in it says so, so "not reached" never reads as "left out". A card of another project is no card here.
   */
  async readCardText(projectId: string, cardId: string): Promise<string> {
    const card = this.deps.db.getCard(cardId);
    if (!card || card.projectId !== projectId || this.deps.isDeleting(card.id)) {
      throw new HttpError(404, `There's no card ${cardId} in this project.`);
    }
    const out = [this.head(card)];
    const idea = section("Idea", `Title: ${card.ideaTitle}`, imagesAsWords(card.ideaText));
    if (card.lane === "ideas") {
      // Park cleared what the earlier start made: the idea is the card, and the branch keeps the rest.
      const park = this.deps.db.eventsOf(card.id, ["park"], { all: true }).at(-1);
      if (park) {
        out.push(section("Parked", `Parked from ${laneName(park.data.lane)} on ${dayOf(park.at)}. That start's work is on ` +
          `branch ${park.data.branch ?? "(none)"}, its spec at ${park.data.specPath ?? "(none)"}.`));
      }
      return [...out, idea].join("\n\n");
    }
    out.push(idea, this.brief(card), this.result(card), this.plan(card), this.check(card), this.issues(card), this.decisions(card));
    const rest = out.join("\n\n");
    return `${rest}\n\n${await this.spec(card, rest.length)}`;
  }

  private head(card: CardRow): string {
    const links = this.deps.waitLinks(card);
    const waitedBy = this.deps.waitedBy(card.id);
    const skipped = routeSkip(card.route).map(laneName);
    const ended = this.ended(card);
    return section(
      "Card",
      `Id: ${card.id}`, `Title: ${card.title}`, `Lane: ${laneName(card.lane)}`,
      ...(card.lane === "ideas" || card.lane === "done" ? [] : [`State: ${STATE_WORDS[this.deps.state(card)]}`]),
      ...(card.size ? [`Size: ${card.size.size} (${card.size.reason})`] : []),
      ...(skipped.length > 0 ? [`Lanes left out: ${skipped.join(", ")}`] : []),
      ...(card.branch && !card.landed ? [`Branch: ${card.branch}`] : []),
      ...(card.worktreePath ? [`Worktree: ${card.worktreePath}`] : []),
      ...(links.length > 0 ? [`${card.lane === "ideas" ? "Waits" : "Waited"} for: ${waitWords(links)}`] : []),
      ...(waitedBy.length > 0 ? [`Waited for by: ${waitedBy.map((w) => `${w.id} “${w.title}”`).join(", ")}`] : []),
      ...(card.landed && ended
        ? [`Landed: commit ${card.landed.commit} “${card.landed.subject}” on ${card.landed.base}, ${ended}`]
        : []),
      ...(card.dropped && ended ? [`Dropped: from ${laneName(card.dropped.from)}, ${ended}. Its work isn't on main.`] : []),
    );
  }

  private brief({ brief }: CardRow): string {
    if (!brief) return section("Brief", "No brief yet.");
    return section(
      "Brief",
      `Title: ${brief.title}`, `Problem: ${brief.problem}`, `Who it's for: ${brief.whoItsFor}`,
      `What done looks like: ${list(brief.whatDoneLooksLike)}`, `Out of scope: ${list(brief.outOfScope)}`,
      `Open points: ${list(brief.openPoints)}`,
    );
  }

  private result(card: CardRow): string {
    if (!card.result) return section("The result", "No result: a spec's sign-off sets it.");
    const checkLeftOut = routeSkip(card.route).includes("check");
    const said = (run: StepRun | undefined) => (!stepOwed(run, checkLeftOut)
      ? `done${run?.link ? `, ${run.link}` : ""}`
      : `still owed${run?.state ? `, ${run.state}` : ""}${run?.reason ? `: ${run.reason}` : ""}`);
    return section(
      "The result",
      `What: ${card.result.what}`, `Goes to: ${card.result.goesTo}`,
      `Steps outside the repo: ${list(card.result.steps.map((step) =>
        `${step.name} (${STEP_WHEN[step.when]}): ${said(card.stepRuns?.[step.key])}`))}`,
    );
  }

  private plan({ plan }: CardRow): string {
    if (!plan) return section("Plan", "No plan.");
    return section(
      "Plan",
      `Steps: ${list(plan.steps.map((step) => `${step.title} (chunk ${step.chunk}): ${step.detail} Check: ${step.check}`))}`,
      `Chunks: ${list(plan.chunks.map((chunk) => `${chunk.name} owns ${chunk.owns.join(", ") || "nothing"}`))}`,
      `Tests: ${list(plan.tests)}`,
    );
  }

  /** Check's newest round of the current start, from its event: a trip back to Build clears `card.check`. */
  private check(card: CardRow): string {
    const round = this.deps.db.eventsOf(card.id, ["check"]).at(-1)?.data as CheckRound | undefined;
    if (!round) return section("Check", "No finished Check round.");
    const bugs = (found: readonly { where: string; problem: string }[] | undefined) =>
      list((found ?? []).map((bug) => `${bug.where}: ${bug.problem}`));
    const tester = testerOf(round.tester);
    return section(
      `Check round ${round.round}`,
      `Reviewer: ${round.summary}`, `Bugs: ${bugs(round.bugs)}`, `Small bugs: ${bugs(round.smallBugs)}`,
      ...(round.stepBugs?.length ? [`Bugs about steps outside the repo: ${bugs(round.stepBugs)}`] : []),
      ...(tester
        ? [
          `Tester: ${tester.outcome}${tester.reason ? ` (${tester.reason})` : ""}. ${tester.summary}`.trim(),
          `How to verify: ${list(tester.bullets.map((b) => `${b.n}, ${b.result}: ${b.text} Evidence: ${b.evidence}`))}`,
          ...(tester.mockup ? [`Compared with the mockup: ${tester.mockup}`] : []),
        ]
        : ["Tester: didn't run."]),
    );
  }

  private issues(card: CardRow): string {
    const issues = this.deps.db.issuesFor(card.id);
    if (issues.length === 0) return section("Spec issues", "None.");
    return section("Spec issues", ...issues.map((issue) => [
      `- Found in ${laneName(issue.foundIn)}, about ${issue.where}: ${issue.problem}`,
      `  Built: ${issue.guess}`, `  Status: ${issue.status}`,
      ...(issue.judgment
        ? [`  Spec keeper: ${issue.judgment.verdict}, ${issue.judgment.level}. ${issue.judgment.reason}`]
        : []),
      ...(issue.answer
        ? [`  The person's answer: ${issue.answer.choice}${issue.answer.words ? `, in their words: ${imagesAsWords(issue.answer.words)}` : ""}`]
        : []),
    ].join("\n")));
  }

  private decisions(card: CardRow): string {
    const decisions = this.deps.db.decisionsFor(card.id);
    if (decisions.length === 0) return section("Decided for the person", "None.");
    return section("Decided for the person", ...decisions.map((d) =>
      `- ${laneName(d.lane)}, by the ${d.source}: ${d.what} Alternative: ${d.alternative}`));
  }

  /** Where the spec stands and where to read it, then its text, or a summary when the read would be too long. */
  private async spec(card: CardRow, before: number): Promise<string> {
    if (!card.specPath) return section("Spec", "No spec yet.");
    const { stands, where, text, why } = await this.specText(card, card.specPath);
    const head = [stands, `The file: ${where}`];
    if (text === null) return section("Spec", ...head, why);
    if (before + text.length <= READ_LIMIT) return section("Spec", ...head, "", text);
    const long = "The spec is too long to send whole";
    try {
      const summary = await this.deps.summarize(card, text);
      return section("Spec", ...head, `${long}. This is a summary: read the file for its exact words.`, "", summary);
    } catch (error) {
      return section("Spec", ...head, `${long}, and there is no summary. ${(error as Error).message} Read the file.`);
    }
  }

  private async specText(card: CardRow, path: string): Promise<{ stands: string; where: string; text: string | null; why: string }> {
    if (card.dropped) {
      const where = card.branch && !card.dropped.branchesGone ? `git show ${card.branch}:${path}` : "gone with the card's branch";
      return { stands: "As it stood when the card was dropped.", where, text: this.deps.droppedSpec(card), why: "Drop kept no copy of it." };
    }
    if (card.landed) {
      const read = await this.deps.landedSpec(card);
      return {
        stands: "As it landed.", where: `git show ${card.landed.commit}:${path}`,
        ...("text" in read ? { text: read.text, why: "" } : { text: null, why: `It can't be read: ${read.error}` }),
      };
    }
    const signedOff = this.deps.db.eventsOf(card.id, ["spec"]).length > 0;
    const stands = card.lane !== "spec"
      ? "Signed off."
      : signedOff
        ? "Signed off before, and open again in Spec: it may hold changes that aren't signed off."
        : "A draft, not signed off yet.";
    if (!card.worktreePath) return { stands, where: path, text: null, why: "The card has no worktree to read it from." };
    return { stands, where: join(card.worktreePath, path), text: readSpec(card.worktreePath, path).text, why: "It isn't written yet." };
  }
}
