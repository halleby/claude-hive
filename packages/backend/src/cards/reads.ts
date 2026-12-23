// A project's cards as text, for a session to read: a project chat's list_cards
// (docs/changelog/2026-12-23-project-chat-starts-and-edits-ideas.md). It only reads: no row, note or event is written.
import { LANES, type Lane, type WaitLink } from "@hive/shared";
import type { CardRow, HiveDb } from "../db";

export interface CardReadsDeps {
  db: HiveDb;
  /** The card is on its way out: no list or read shows it. */
  isDeleting(cardId: string): boolean;
  /** What a card waits for, as the page sees it. */
  waitLinks(card: CardRow): WaitLink[];
}

/** Who reads the list: a chat marks the cards made from it, and a card's own session marks its card. */
export type ReadFrom = { chatId: string } | { cardId: string };

/** A lane's name as the board shows it. */
export const laneName = (lane: Lane): string => LANES.find((l) => l.id === lane)?.name ?? lane;

/** What a card waits for, in words, with the ids another call needs. */
const waitWords = (links: readonly WaitLink[]): string =>
  links.map((link) => `${link.id} “${link.title ?? "a card that's gone"}”${link.lane ? ` (${laneName(link.lane)})` : ""}`).join(", ");

export class CardReads {
  constructor(private readonly deps: CardReadsDeps) {}

  /** The project's cards outside Done, in board lane order and oldest first within a lane. */
  projectCards(projectId: string): CardRow[] {
    const order = new Map(LANES.map((lane, i) => [lane.id, i]));
    return this.deps.db.listCards()
      .filter((card) => card.projectId === projectId && card.lane !== "done" && !this.deps.isDeleting(card.id))
      // The sort is stable, so a lane keeps listCards' oldest first.
      .sort((a, b) => order.get(a.lane)! - order.get(b.lane)!);
  }

  /**
   * list_cards: one line per card. An idea the asking chat made, still in Ideas, comes with its text as it is now, so an
   * edit starts from what you changed on the Ideas page.
   */
  cardList(projectId: string, from: ReadFrom): string {
    const cards = this.projectCards(projectId);
    if (cards.length === 0) return "The project has no cards outside Done.";
    const chatId = "chatId" in from ? from.chatId : null;
    const marker = chatId !== null ? "from this chat" : "this card";
    const marked = (card: CardRow) => ("chatId" in from ? card.chatId === from.chatId : card.id === from.cardId);
    const lines = cards.map((card) => {
      const links = this.deps.waitLinks(card);
      const line = [
        `- ${card.id}`, `“${card.title}”`, laneName(card.lane),
        ...(marked(card) ? [marker] : []),
        ...(links.length > 0 ? [`waits for ${waitWords(links)}`] : []),
      ].join(" · ");
      if (chatId === null || card.chatId !== chatId || card.lane !== "ideas") return line;
      return `${line}\n  Text: ${card.ideaText.replace(/\n/g, "\n  ")}`;
    });
    return [`The project's cards outside Done, in board order: id · title · lane · ${marker} · what it waits for.`, ...lines].join("\n");
  }
}
