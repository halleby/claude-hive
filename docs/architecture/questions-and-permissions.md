# Architecture — Questions and Permissions

`canUseTool` catches **questions** (`AskUserQuestion`). Permission requests are decided by Claude Code's auto mode, which every session runs in.

- **In a chat lane,** a question goes straight to the page as part of the conversation.
- **In a hands-off lane,** a question goes to the manager ladder. Until the manager exists, the planner's, the developer's and the reviewer's questions come straight to you on the card page, like a chat lane's. The setup's questions are refused: it runs in the background with nobody to ask. So are the spec keeper's, during its turns, and the feedback reader's. A question the spec keeper's judgment raises in Check goes straight to the page, like a blocked build's in Build. It isn't a session's question, so the manager never sees it. An amendment's spec writer may ask you: the card is in Spec, so its questions are Spec chat.
- **In a project chat,** a question goes to the chat's page, kept on the chat's row, and puts a ● on the project's Chat, on its heading on Home. It is a Home entry too, and counts in the header's count: `Hive.waitingChats()` lists each chat with an open question in `GET /api/for-you`'s `chats`, and the Notifier reads the same list (`docs/changelog/2026-12-23-waiting-chats-on-home.md`). Home's entry has nothing to answer with. A permission request auto mode passes on is denied, since a chat never needs to change anything.
- **A question belongs to its lane** (`docs/specs/2026-12-06-old-questions-close-when-the-card-leaves.md`). `pending_items.lane` is the card's lane when the item opened, filled by `HiveDb.insertPending` from the card's row. A lane change closes the open items of the lane left, with a line in that lane's chat (see Card Moves). In `canUseTool`, before `insertPending`, the session's open items that have no live waiter and no `issueIds` close with `{ withdrawn: true }` and no chat line: they are cut-off copies of the question being asked. Two live questions from parallel subagents stay open. `openPendingFor` returns an open keeper item first, then the newest; session-scoped readers (`dropOpenPending`, Pause's check, the paused turn's end, `sessionSummary`'s `asking`, `liveWork`'s `asks`) use `openPendingForSession`. Two questions of one session can be open at once, when its subagents ask in parallel: answering one shows the next, and the card stays needs you until the last is answered (`docs/changelog/2026-12-23-parallel-questions-and-safer-moves.md`). **Stop closes the question** it interrupts: the SDK aborts the `canUseTool` call before the turn ends, which takes its waiter away, so `Hive.aborted` and `ProjectChats.aborted` keep the item's id until the turn's end closes the row (`docs/changelog/2026-12-31-back-a-lane-before-sign-off.md`). A project chat holds one: a second question while one waits is denied, and the session asks it afterwards.
- **Chat about this's press** is an answer of `{ talk: true }`, with no words yet (`docs/changelog/2026-12-23-chat-about-this-closes-at-the-press.md`). The chat notes the question as not answered at once. In the **talk** lanes and a project chat it closes the item, and the waiting call gets `talkResult()`: say you're listening and end the turn. On a card, `sayListening()` adds the `waiting` status. Your next message is an ordinary one. With no turn waiting, after a restart, it closes the item and starts no turn. Where the wording is **ask-again**, the item stays open with `talking: true` in its payload, the call goes on waiting, and the card stays needs you. `{ answers }` and a second press on it get a 409. Your words come as `{ chat }`, from the talk box (`components/TalkBox.tsx`), a Home entry or the reply box. A talking item shows before a newer question of its card, and after the keeper's.
- **Your words about a question** (`docs/specs/2026-11-29-chat-about-this.md`, `docs/specs/2026-11-30-chat-about-this-works-like-claude-code-s.md`) are an answer of `{ chat }`: they close a question unanswered and go to the session. The waiting `canUseTool` call returns `{ behavior: "deny", message }` with no `interrupt`, so the turn carries on and reads your words as the question's result: a Plan, Build or Check turn doesn't end without its report. The message says what to do with them. The **talk** wording (Refine, Mockup, Spec, project chats) follows Claude Code's own: reply to your words in plain words, end the turn and wait for you, and ask again, reformulated, only once the talk has settled it. Nothing in code holds a re-ask back. The **ask-again** wording (Plan, Build, Check, and an amendment's own turn) says to ask again with `AskUserQuestion` with its reply in the question, or carry on if your words settle it, and not to end the turn to wait. The reply box takes the same path while a question waits, on cards and in project chats, so typing there no longer answers. Excluded: the spec keeper's questions (`issueIds`), permissions, and a question the spec writer asks while a review is applied, stamped `duringReview` when it opens, which the reply box still answers. The server refuses `{ chat }` and `{ talk }` on those with a 400, and shared `canChatAbout` decides for both server and page. A question whose turn is gone gets `chatAsMessage` as a new turn, as a late answer gets `answerAsMessage`. A message that starts with a command talks nothing over (`docs/changelog/2026-12-23-command-list-with-slash.md`): under the talk wording the question stays open and the command waits behind it, and under the ask-again wording it's refused with 409.
- **A permission request auto mode passes on** to `canUseTool` instead of deciding becomes a `permission` item on the card page, in every lane, and Home lists it. None was passed on in our tests. Ship has no item of its own: Land on main is its approval, and it asks first on Home (`docs/changelog/2026-12-16-land-on-main-is-ship-s-approval.md`).

```
    Build session          Session runner          Manager session                Page
    (a developer)                                   (short-lived)                 (you)
          │                       │                       │                         │
          │ AskUserQuestion       │                       │                         │
          │ "Round font size      │                       │                         │
          │ up or down?"          │                       │                         │
          │──────────────────────>│                       │                         │
          │                       │ canUseTool():         │                         │
          │                       │ Build is hands-off    │                         │
          │                       │──────────────────────>│                         │
          │                       │                       │ 1 rulebook, spec,       │
          │                       │                       │   earlier answers       │
          │                       │                       │ 2 spec? → spec keeper   │
          │                       │                       │ 3 minor, invisible?     │
          │                       │                       │ 4 otherwise: ask        │
          │                       │<──────────────────────│                         │
          │                       │ verdict, source,      │                         │
          │                       │ recommendation        │                         │
          │                       │                       │                         │
  ── steps 1-3: answered ───────────────────────────────────────────────────────────│
          │<──────────────────────│                       │                         │
          │ tool result,          │                       │                         │
          │ carries on            │                       │                         │
          │                       │ logged on the card    │                         │
          │                       │                       │                         │
  ── step 4: forwarded ─────────────────────────────────────────────────────────────│
          │                       │────────────────────────────────────────────────>│
          │                       │                       │                         │ question, original options,
          │                       │                       │                         │ card and lane, recommendation
          │                       │<────────────────────────────────────────────────│
          │                       │ your answer,          │                         │
          │                       │ logged on the card    │                         │
          │<──────────────────────│                       │                         │
          │ carries on            │                       │                         │
```

- **Options are never retyped.** The runner keeps the session's original question and options, and the manager's reply only adds a recommendation.
- **When you answer a forwarded question,** a one-off manager session suggests a rule from your answer. The suggestion waits for you to accept or drop.
