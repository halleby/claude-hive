# Old questions close when the card leaves their lane

A question or permission now closes when the card leaves the lane it was asked in, with a line in that lane's chat:
"Not answered, the card left Build:". Answering a closed question is refused and starts no turn.
The spec keeper's question shows first, and Check holds the card while any issue waits, on every way out.
Card `0a0bce69` (6 Dec) showed why: stale copies of a developer question hid the keeper's question, and a later batch
moved the card to Try it with an issue still waiting. Built to
`docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md`.

## Detail
- The close sits in `HiveDb.updateCard`'s lane-change transaction, with a hook (`onQuestionsClosed`, set in the `Hive`
  constructor) for the chat line, the live waiter and `pending.updated`. Rejected: closing at each move's call site
  (about 40 places, and the next move forgets), and inferring the lane from the session (wrong for keeper items, which
  hang on the spec writer's session but are asked in Build or Check). `pending_items.lane` stores the card's lane at
  open time.
- Rejected: closing a session's live questions when it asks again. That would interrupt a turn whose parallel subagents
  ask together. Only copies with no live waiter and no `issueIds` close, with no chat line.
- Rejected: keeping keeper questions open in any lane, and guarding every exit but keeping keeper questions open
  outside Check. The first would keep the Try it branch of `moveAfterAnswers`. Narrowing the promise to a judged batch
  would leave the `0a0bce69` dead end open on the other ways out of Check.
- `HiveDb.openPendingFor` is keeper-first: an open keeper item, then the newest. `dropOpenPending`, Pause's check, the
  paused turn's end, `sessionSummary`'s `asking` and `liveWork`'s `asks` moved to `openPendingForSession`, since
  they mean the session's own items. `askWaitingIssues` replaces an open keeper item. `moveAfterAnswers` waits only
  for keeper items and has no Try it branch.
- Changed test, with the person's yes in the Spec chat on 2026-12-06: `keeper.test.ts` "a card caught in Try it with a
  question still goes to Build on Change the code" is now "a Check question closes when the card enters Try it, and
  answering it is refused". It answered a Check question from Try it, which can no longer happen.
- Earlier entry: `2026-11-28-keeper-questions-in-check` made Check the lane that asks. This entry keeps the card there.
- Non-goal: a card already stranded outside Check with a `waiting` issue is not repaired. It still needs Park or a hand
  edit in the database. The startup sweep closes its open keeper question, and nothing more.
- Not verified: no run against the live database. The startup sweep is tested on in-memory rows moved with raw SQL.
