// The summary read_card gives of a spec too long to send whole (docs/changelog/2026-12-23-project-chat-reads-cards.md):
// a one-off session with no tools that reads only its message, as Next's ranker is, on the model its role file names.
import { createHash, randomUUID } from "node:crypto";
import { limitWords } from "@hive/shared";
import type { RestartGate } from "../restart/gate";
import type { Role, SessionRunner, TurnOutcome } from "../sessions/types";
import { parseSpecSummaryReport, SPEC_SUMMARY_SCHEMA } from "../spec/reports";
import type { LimitHold, Schedule } from "../usage/limitHold";

/** The summary's role file. */
export const SPEC_SUMMARIZER = "spec-summarizer";
/** A summary that takes longer is stopped: the chat's turn waits for it. */
export const SUMMARY_LIMIT_MS = 90_000;

export interface SpecSummariesDeps {
  runner: SessionRunner;
  role(name: string): Role;
  limit: LimitHold;
  gate?: RestartGate;
  timer: Schedule;
  /** Where the session runs: the hive's data folder. It reads no files there. */
  cwd(): string;
}

const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

export class SpecSummaries {
  /** Each card's last summary, with the hash of the spec it is of; kept until a restart. */
  private readonly kept = new Map<string, { hash: string; summary: string }>();

  constructor(private readonly deps: SpecSummariesDeps) {}

  /** The summary of a card's spec, made once per text; throws why there is none, as a sentence. */
  async summarize(cardId: string, text: string): Promise<string> {
    const hash = createHash("sha256").update(text).digest("hex");
    const kept = this.kept.get(cardId);
    if (kept?.hash === hash) return kept.summary;
    const hold = this.deps.limit.standing();
    if (hold) throw new Error(`The ${limitWords(hold.type)} holds.`);
    if (this.deps.gate?.up) throw new Error("The hive is about to restart.");
    const summary = await this.ask(text);
    this.kept.set(cardId, { hash, summary });
    return summary;
  }

  private async ask(text: string): Promise<string> {
    const turn = this.deps.runner.start(
      {
        sessionId: randomUUID(), resume: false, cwd: this.deps.cwd(), role: this.deps.role(SPEC_SUMMARIZER),
        message: `Summarize this spec.\n\n${text}`, outputFormat: SPEC_SUMMARY_SCHEMA, strictMcp: true, noTools: true,
      },
      {
        onTextDelta: () => {}, onTextBlock: () => {}, onActivity: () => {}, onChecklist: () => {}, onMessage: () => {},
        onSessionCreated: () => {},
        // The spec is text the hive doesn't control, so the session has no tools, and one that still asks is refused.
        canUseTool: async () => ({ behavior: "deny", message: "You have no tools here. Summarize from the message." }),
      },
    );
    let late = false;
    const cancel = this.deps.timer(SUMMARY_LIMIT_MS, () => {
      late = true;
      void turn.interrupt().catch(() => {});
    });
    let outcome: TurnOutcome;
    try {
      outcome = await turn.done.catch((error: unknown): TurnOutcome => ({ kind: "error", message: (error as Error).message }));
    } finally {
      cancel();
    }
    if (late) throw new Error(`It took longer than ${SUMMARY_LIMIT_MS / 1000} s and was stopped.`);
    if (outcome.kind === "error") {
      const { apiError } = outcome;
      // The plan is one account: this hit holds every hands-off turn, as the ranker's does, and notifies nothing.
      if (apiError?.kind === "limit") {
        this.deps.limit.hit({
          type: apiError.limit?.type ?? "unknown", resetsAt: apiError.limit?.resetsAt ?? null, cardId: null, notice: "none",
        });
      }
      throw new Error(sentence(apiError?.text || outcome.message));
    }
    const report = outcome.interrupted ? null : parseSpecSummaryReport(outcome.report);
    if (!report) throw new Error("The summary's session didn't report.");
    if (report.status === "blocked") throw new Error(sentence(report.reason));
    return report.summary;
  }
}
