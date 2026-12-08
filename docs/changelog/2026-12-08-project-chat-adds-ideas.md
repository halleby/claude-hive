# Project chat adds ideas when you ask

A project chat now has a hive tool, `add_idea`. When you ask in words ("add that as an idea", "add points 2 and 4 as
ideas"), the chat adds each idea to the project's Ideas lane at once, with a copy of the chat and a "Made an idea"
line that links to the card. No form opens. Make it an idea and Make it phases work as before. Built to
`docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md`.

## Detail
- **Revisits `2026-11-28-project-chat`,** which rejected a `draft_idea` tool because the session would choose whether
  to call it. That reason still holds for Make it an idea, which stays a fixed-format turn. `add_idea` is different:
  the call follows your words, so a tool fits.
- **One idea per call,** input `{ title, text }`. Each call adds one card and answers in text, so one bad idea doesn't
  stop the others. Rejected: one call with a list of ideas, where one bad entry fails the lot.
- **The tool is on every turn of the chat's session, draft turns too.** A draft turn's call is refused in text: "Not
  added: this turn drafts for the person's form." Rejected: offering it on chat turns only, which changes the tool list
  between turns, costs the prompt cache, and can leave a resumed session without a tool its history calls.
- **The whole add rule rides in the tool's description:** ask in words only, once per idea, never offer or ask, and
  name each idea added or refused. A chat keeps the instructions of its first turn, so a chat from before this change
  still reads "Never change anything" in its role. The description reaches every turn, so old and new chats add alike.
  Rejected: the rule at the top of each chat message, as `sayWaiting()` does, which makes every message longer.
- **Known gap: only instructions stop an unasked add.** No code can tell your ask from the chat's own offer. `add_idea`
  is pre-allowed like every hive tool, so it never reaches the chat's `canUseTool`. Tests can't show what a model
  chooses: the no-unasked-add and no-offer rule is checked by hand in Try it.
- **The add leaves the chat's draft form alone.** `Hive.addIdeaFromChat` skips `createCard`'s two form rules: it
  doesn't close an open form, and it isn't refused while the form waits on an Add & start (`START_OR_CLOSE`).
  `checkIdeaAdd` takes a `skipFormWait` flag for that.
- **The card's copy of the chat stops at the call:** your ask and the chat's text before the call are in it; the
  reply after the call isn't.
- **A failure that isn't an `HttpError`** answers "Not added: <message>" and goes to the chat's log, so the tool never
  throws into the session.
- **`roles/phases-draft.md`** now skips ideas already made from the chat, as `roles/idea-draft.md` did. Both drafts
  list them from `cardsFromChat`, which counts tool adds too.
