# Chat about this closes the question at the press

Pressing Chat about this now closes the question at once, and there is no way back to its options. In Refine, Mockup,
Spec and project chats the session says it's listening and ends its turn, and the cursor is in the reply box. In Plan,
Build and Check its turn waits, and a talk box stands where the question stood until you send your words.

## Detail
- Ports Martin's `be6cc19`, and revisits `2026-11-29-chat-about-this` and `2026-11-30-chat-about-this-talk-wording`:
  before, the press only opened a box in the card, and nothing reached the session until Send.
- **An amendment's own turn** must end with its report, so its question waits as Build's does. Its lane has a reply box,
  so the words go there and no talk box is drawn.
- **Where the talk box stands:** in the question's own place, over the work, on Home and in a stacked page's lead.
  Martin puts it under the chat; here Plan to Check's chat is a narrow side column.
- **`talking` is in the item's payload,** not in a column of its own: no migration, and the page gets it as it is.
- **With several questions open,** the one you talk over stays in front of a newer one, so the box you write in isn't
  taken away. The spec keeper's question still comes first.
- **After a restart** a press in a talk lane tells the session nothing: its transcript ends on the question, and your
  next message follows it. A talk box survives the restart, and your words then go as a new turn.
- **Home:** the press opens the card page to write, except when a refusal keeps you there. A question you talk over says
  "Not answered, to talk it over: …" with Reply, and its opened entry holds the talk box.
- **Tests changed, since they pinned the box inside the question card:** in `PendingCard.test.tsx` the "Chat about this"
  tests now render a `talking` question ("swaps the options for a message box…" is "has no options, and sends on a click
  or Enter…"), "Back to the question restores the options with the pick as left" is gone with the button, and "keeps the
  formatted question in a div legend while you chat about it…" renders a `talking` question; "offers Chat about this on a
  question, and sends it through api.answer" in `ForYouEntry.test.tsx`; and "chats about a question through the chat's
  endpoint…" in `ProjectChat.test.tsx`.
- Not covered: a real session's reply to the press's words. The tests run on the fake runner.
