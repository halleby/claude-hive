# Writing rules leave repo text to the repo, and write_brief says what it answers

`roles/shared/writing.md` now says that docs, changelog entries and product text that land in the repo follow the
repo's own style and readers, as code and comments already did. The STE rules stay for what the person reads from a
session, a spec included. `write_brief`'s description now says what the tool answers: saved and shown next to the
chat, or not saved because the title or problem is empty or the card was parked. It was the one hive tool
whose description gave no answer.

## Detail
- **Why now.** A prompt audit on 2026-12-31 found the rule unscoped for repo text. Opus 5.6 follows a blanket style
  rule literally, so a developer or designer session could write UI text or a changelog in STE's 20-word sentences.
  The person's global CLAUDE.md made the same split the same day. Revisits `2026-12-07-sessions-write-in-asd-ste100`.
- **The spec stays as written.** `docs/specs/2026-12-07-hive-sessions-write-in-asd-ste100.md` quotes the old line.
- **Who gets it.** A session keeps the instructions of its first turn (`docs/architecture/roles.md`), so the new line
  reaches sessions that start after this change; a running one keeps the old line. The tool description reaches every
  turn, older sessions too, once the hive restarts. Not re-tested here: `sdkRunner.ts` sends the role text with every
  turn, a resumed one too, and whether Claude Code reads it again on resume was not checked.
- **Not covered.** `set_mockup`'s description gives no answer either; it was left for a later change. Nothing
  measured whether live sessions write repo text differently now.
