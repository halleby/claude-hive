# A project chat starts and changes ideas when you ask in words

A project chat can now add phases, start an idea and change an idea's title, text or
Waits for, beside adding ideas. It does each only when you ask for it in words, through
the same paths as the buttons, so Start still waits for the cards the idea waits for.
Each start and change leaves a line in the chat that links to the card, and a change's
line keeps the words it replaced.

## Detail
- Ports Martin's `5a51b48`. Builds on `2026-12-08-project-chat-adds-ideas`, whose rules
  stand: ask in words only, one `add_idea` call per idea, never an offer.
- Left out: his chat asks "Make this an idea?" by itself. The 12-08 entry rejects offers.
- Left out: a `start` option on the add tools. An add never starts; the chat calls
  `start_idea` after it, so each start is its own ask and has its own line.
- `start_idea` and `edit_idea` reach only ideas made from that chat and still in Ideas.
  A typed idea, or another chat's, is refused in text.
- **Known gap, as on 12-08: only instructions stop an unasked call.** No code can tell
  your ask from text the chat read. The rule stands in `roles/project-chat.md` and in
  each tool's description, since a chat from before this keeps its first instructions.
  So code holds the bounds: only this chat's own ideas, in its own project and still in
  Ideas; at most three starts in one turn; each call with its line in the chat; and an
  edit's old words kept in that line. No confirm dialog: your ask is the yes.
- A message can reach a chat twice, after the plan's limit lifts or after Esc. So a
  chat's own add refuses an idea whose title and text match a card it made already.
- The card's copy of the chat catches up when the chat starts or changes the idea, so the
  product owner reads your last words. A start from the page doesn't catch up, as before.
- Changed test: `roles.test.ts`, "lists the project chat with its add_idea tool, and the
  idea draft with its report", now "… with its idea tools, …": the tool list and
  `add_idea`'s new `waitsFor`.
