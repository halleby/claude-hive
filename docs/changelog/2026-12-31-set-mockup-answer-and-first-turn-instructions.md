# set_mockup says what it answers, and a resumed session keeps its first instructions

`set_mockup`'s description now says what the tool answers: what the Mockup panel opens or lists, or "Not saved:" with
the reason. `roles/spec-summarizer.md` gives the reason for its 12,000-character limit. A probe on 2026-12-31 confirmed
`docs/architecture/roles.md` on this account: a resumed session keeps the system prompt of its first turn until it is
compacted.

## Detail
- **The probe.** Two turns of one Agent SDK 0.3.332 session on Haiku, outside the hive: the first appended "The code
  word is APPLE.", the resumed one "The code word is BANANA.", and the resumed turn answered "APPLE". The SDK's types
  say why: with `snapshot` unset, as `sdkRunner.ts` leaves it, Claude Code records the system prompt on the first
  request and sends that record on every later request and resume, until compaction. They also say the recording is
  still rolling out per account, so another account may render the prompt fresh each turn.
- **What follows.** A changed role file, shared rule or rulebook reaches only sessions that start after it. This settles
  the open point in `2026-12-31-writing-rules-leave-repo-text-alone`. A compacted session renders its prompt again, so a
  long session can pick up a changed role file partway through.
- **The summary limit.** The summary takes the spec's place in a card read that is meant to stay under `READ_LIMIT`,
  60,000 characters, with the plan and issues sent whole beside it (`2026-12-23-project-chat-reads-cards`). No code
  checks the summary's length; the role's words and the report schema's description are all that hold it.
- **Measure-only items from the 2026-12-31 harness audit** are follow-ups: `effort-per-role-on-current-models.md` and
  `developer-subagents-per-card.md`.
