# Spec's bar names the right blocker while a question waits

While the spec writer's question or permission waits, Spec's Review, Review & sign off and Sign off are greyed with
"Wait for the spec writer to finish" or a review reason. The real blocker is your answer. `reviewReason` and
`signOffReason` in `packages/shared/src/laneActions.ts` never read `pending`. This change makes both check `pending`
first and say "Answer the spec writer first", the words `busyReason` already gives Refine and Mockup.

## Outcome

**What you get:**

- While the spec writer's question or permission waits on a written spec, Review, Review & sign off and Sign off are
  greyed with "Answer the spec writer first" on the card page, at 40rem or wider. This reason wins over every review
  reason. Before the spec has text, the lane bar shows none of the three; below 40rem, it hides them and the reason
  line while a question waits.
- With nothing waiting, every reason stays as it is today.

**How to verify:**

- Open a Spec card whose spec is written, at desktop width, while the spec writer's question waits. The lane bar's
  reason line says "Answer the spec writer first". Point at Review, Review & sign off and Sign off: each title says
  the same words.
- Answer the question on a spec with no review yet. Once the spec writer's turn ends, the reason line says "Run the
  review first", as today.
- On a reviewed spec, send the spec writer a message. While it works with no question waiting, the reason line says
  "Wait for the spec writer to finish", as today.
- Run `npm test` and `npm run typecheck` at the repo root. Both pass.

## The result

- **What:** The Spec lane's greyed reasons, in `packages/shared/src/laneActions.ts`.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The question comes first** (extends). `reviewReason` and `signOffReason` check `input.pending` before any other
  reason, as `busyReason` does for Refine's Goods and Mockup's Keep. The person chose in Refine that it also wins over
  the review reasons, such as "Wait for the review" while a review is applied.
- **The words come from `busyReason`** (reuses). Both functions get the pending reason from
  `busyReason(input, "spec writer")`, so "Answer the … first" has one template. `reviewReason` takes `busyReason`
  whole, since its running-turn line already reads "Wait for the spec writer to finish". `signOffReason` takes only
  the pending branch: with a running turn and nothing waiting, it keeps "Run the review first" and the other review
  reasons.
- **`signOffReason` takes the whole input** (extends). Its signature goes from `(review, turnRunning)` to
  `(input: LaneActionInput)`, the same as `reviewReason`. It is private to the file and has one caller, `rule()`.
- **A question with no running turn greys the buttons too** (diverges). A question outlives its turn across a restart
  (`docs/architecture/restarts-and-long-waits.md`). Today Review and Sign off are enabled then; after this change they
  are greyed. The server still accepts both then, since `Hive.review` and `Hive.signoff` refuse only on a running
  turn. In Refine and Mockup the server refuses on an open item too. The brief keeps the server as it is.
- **Home shows no new words** (reuses). `forYouActions` in `packages/backend/src/board/forYou.ts` offers only Pause on
  a question or permission entry. A Spec card with an open question is always that entry, so no Home entry shows
  Review or Sign off then. Home reads the same rule, so it stays right if that ever changes.

## Non-goals

- The server's refusal words for Review and Sign off in `hive.ts` ("Wait for the running turn to finish.").
- Other lanes' reasons. Refine and Mockup already use `busyReason`.
- The look of the lane bar or its reason line.

## Design

Two private functions in `packages/shared/src/laneActions.ts` change. Nothing else in the rule table moves.

```ts
/** Why Sign off is greyed, or null when it is enabled. A waiting question or permission comes first. */
function signOffReason(input: LaneActionInput): string | null {
  if (input.pending) return busyReason(input, "spec writer");
  const review = input.spec?.review ?? "none";
  if (review === "fresh" || review === "skipped") return input.turnRunning ? "Wait for the spec writer to finish" : null;
  // "none", "stale", "unfinished" and the rest as today
}

function reviewReason(input: LaneActionInput): string | null {
  const busy = busyReason(input, "spec writer");
  if (busy) return busy;
  // no text, running or applying, unfinished, fresh: as today
}
```

`rule()`'s `signoff` case calls `signOffReason(input)`. `review` and `review-signoff` keep `reviewReason(input)`, so
Review & sign off still has exactly Review's reasons.

| The card | Review, Review & sign off | Sign off |
| --- | --- | --- |
| A question or permission waits, any review state | Answer the spec writer first | Answer the spec writer first |
| Nothing waits | As today | As today |

The card page reads the reasons through `laneActionsFor` and `greyedReason`. Sign off is Spec's main action, so the
reason line shows its reason. The lane bar's quiet state while a question waits stays as it is.

The shared rule's tests gain a waiting question for `review`, `review-signoff` and `signoff`, in each review state and
with no spec. The shared rule's existing assertions set no waiting question, so none of them changes. One frontend
test changes, with the person's yes. `Card.test.tsx`'s "each lane action shows once" loop reads the bar's buttons with
`queryAllByRole` in place of `getAllByRole`. Its "Spec with a question, stacked" case now has no button in the bar: at
phone width `LaneBar` hides greyed buttons while a question waits, and all three are greyed then.

The change adds `docs/changelog/2026-12-16-spec-reasons-while-a-question-waits.md`. It cites
`2026-12-03-skins-and-the-coupon-track-on-the-card-page`, which gave Refine and Mockup the same rule. The item "Spec's
reason line names the wrong blocker while a question waits" leaves `docs/CLAUDE_TODO.md`.

## Alternatives considered

- **`busyReason` whole in `signOffReason`.** Rejected: a running turn with nothing waiting would then say "Wait for the
  spec writer to finish" in place of "Run the review first". The brief keeps today's reasons when nothing waits.
- **The pending check in `rule()`,** as Refine's `busyReason(…) ?? …`. Rejected: Spec's order then lives in two places,
  and the reason functions' own comments no longer tell the whole order.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two private functions and their tests in one shared file, plus a changelog entry. The
  order is settled here, so the work needs no design calls.

## Amendments

- 2026-12-17: Design now says `Card.test.tsx`'s "each lane action shows once" loop uses `queryAllByRole`. Its "Spec with a question, stacked" case has no button in the bar at phone width, and the person approved the change in Build.
