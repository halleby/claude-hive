# A project chat that asks you something is an entry on Home

A project chat's question now has an entry of its own on Home, "Chat · question", among
the cards by how long it waits. It counts in Home's count, in a folder's, and in the
phone's silent status line. The entry shows the question to read, and Open the chat is
where you answer it.

## Detail
- Ports Martin's `60e19e2`. Left out: his app-icon badge, which this fork doesn't have.
- This changes what CONCEPT.md said before, that a chat never becomes a Home entry. A new
  reply is still no entry: it asks nothing (`2026-12-12-project-chat-unread-replies`).
- Rejected answering on Home: a chat's question leans on the talk above it, and the entry
  would need the whole chat to show it.
- `chats.pending_since` holds when the question was asked. `updated_at` can't stand in: it
  moves with every message, and the entry would jump down the list. A question that waited
  while the hive was updated reads `updated_at` once.
- The Notifier reads its chat questions from the same list as Home (`Hive.waitingChats()`),
  so a question can't notify and be missing from Home, or the reverse.
- Changed test: `chats.test.ts`, "puts a question on the chat, not on For you or any card,
  and the answer goes back to the turn", now "puts a question on the chat and on Home, not
  on any card, and the answer goes back to the turn".
