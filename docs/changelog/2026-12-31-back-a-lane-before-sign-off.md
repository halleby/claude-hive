# Back to Refine and Back to Mockup before sign-off

Until its first sign-off, a card in Mockup or Spec can go back to Refine, and one in Spec to Mockup. The brief, chats,
mockup and worktree stay, and no turn starts. Leaving Spec drops the draft spec, so it asks first. The next spec writer
gets what you told the one before it. Stop now also closes the question it interrupts, on a card and in a project chat.

## Detail
- Ported from Martin's `e9139f4f`. Before it, a wrong brief found in Spec meant Park, which clears the mockup and spec, or
  arguing it out with the spec writer.
- After a sign-off nothing changes: Back to Refine is a stopped card's way out (`2026-12-16-way-out-for-stopped-cards`).
- Rejected keeping the draft spec: its writer had read the old brief, and a new writer that finds a spec file edits it
  instead of writing from the chats.
- Git runs before the database, and each step is safe to run again, so a failure leaves the card in Spec and a second
  press finishes.
- The session it comes back to learns of the move at the top of its next turn (`sessions.back_note`), after a command
  when the first thing you send is one.
- Six buttons don't fit one row in Spec at 1440 px, so Back to Mockup starts a second row, and the buttons of each row
  are one width. A card with no mockup keeps one row, and a phone keeps its own dock.
- **The Stop fix.** The SDK aborts a question's call before the turn ends. The abort removed the waiter, and the turn's end
  closed only questions with one, so the question stayed on Home with nobody to answer it to.
