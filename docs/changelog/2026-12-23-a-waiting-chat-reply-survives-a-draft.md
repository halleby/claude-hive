# A project chat's waiting reply survives Make it an idea

A project chat's reply that hits the plan's limit runs again when the limit lifts. Pressing Make it an idea meanwhile
used to drop that. The reply now stays waiting: it runs at the lift, or as the draft ends when the limit lifted while it
ran.

## Detail

- A draft turn no longer clears `Chat.retryOnLift` or replaces `Chat.lastMessage`.
- One test in `chats.test.ts` pinned the cleared retry, and now pins the kept one.
