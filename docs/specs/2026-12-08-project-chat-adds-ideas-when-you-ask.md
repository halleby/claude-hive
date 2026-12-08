# Project chat adds ideas when you ask

A project chat gets its first hive tool, `add_idea`. When you ask in words ("add that as an idea", "add points 2 and
4 as ideas"), the chat calls it once for each idea. Each call adds a card to the project's Ideas lane with a title
and text the chat wrote, a copy of the chat, and a "Made an idea" line in the chat that links to the card. There is
no form. Make it an idea and Make it phases stay as they are. Only the chat's instructions keep it from adding an
idea you didn't ask for.

## Outcome

**What you get:**

- In a project chat, you write "add that as an idea", and the card is in the project's Ideas lane at once, with no
  form.
- One message can add several ideas: one card and one "Made an idea" line for each.
- Each card carries a copy of the chat, and the product owner reads it first in Refine.
- The chat adds ideas only when you ask in words. It never offers to add one.

**How to verify:**

- Talk about a problem in a project chat, then write "add that as an idea". The chat's log shows "Made an idea:
  <title>." with a link. The card is in the project's Ideas cell with a title and a few sentences of text. No draft
  form opens.
- Ask the chat for a numbered list of options, then write "add points 2 and 4 as ideas". Two "Made an idea" lines
  and two cards appear, one for point 2 and one for point 4.
- Open one of those cards: Ideas shows the "Project chat" panel with the copy. Start it: the product owner's opening
  refers to the talk in the chat.
- Open a chat made before this change and write "add that as an idea": the chat adds it, as a new chat does.
- Talk for several turns without asking: no idea is added, and the chat doesn't ask whether to add one.
- After the chat added an idea, press Make it an idea: the draft is a different idea, or the form says the chat holds
  no new one. Role prompts lists `add_idea` under `project-chat`.

## Key decisions

- **A hive tool, `add_idea`, for the chat's own turns** (extends). It joins `HIVE_TOOLS` in
  `sessions/hiveTools.ts`, beside `write_brief` and `set_status`. `docs/changelog/2026-11-28-project-chat.md` rejected
  a `draft_idea` tool because "the session would choose whether to call it". That reason still holds for Make it an
  idea, which stays a fixed-format turn. Here the call follows your words, so a tool fits.
- **One idea per call** (new). The input is `{ title, text }`. "Add points 2 and 4" is two calls. Each call adds one
  card and gives one answer, so one bad idea doesn't stop the other.
- **The chat binds its tool from `ROLE_TURNS`** (extends). `ROLE_TURNS["project-chat"]` gets
  `tools: ["add_idea"]`. `ProjectChats.startTurn` builds the `HiveTools` from it, as `Hive.hiveToolsFor` does for a
  card's roles. So the Role prompts page shows the tool with no change of its own.
- **The add goes through a new `Hive.addIdeaFromChat`** (extends). It reuses `checkIdeaAdd` and `writeIdea`: the
  card, `cards.chat_id`, and the copy of the chat's messages. Then it calls `emitCard` and `chats.ideaMade`, as
  `createCard` does. `ProjectChats` reaches it through a new dep, `addIdea`, which `server.ts` passes.
- **The add leaves the chat's draft form alone** (diverges from `createCard`). `createCard` closes the chat's open
  form and refuses while the form waits on an Add & start (`START_OR_CLOSE`). Both rules exist for the form's own
  Add. A tool add skips both, so an open form stays open with its text.
- **The tool is on every turn of the chat's session, draft turns too** (reuses). A card session's tools stay the
  same under its riders, such as the spec keeper's. A fixed tool list keeps the prompt cache, and a resumed session
  never loses a tool that its history calls. A draft turn's call is refused in text.
- **Only the instructions stop an unasked add** (reuses). As for every role, the text sets the limit, here in two
  places: `roles/project-chat.md`, and the description of `add_idea`. No code can tell your ask from the chat's own
  offer. `add_idea` is pre-allowed like every hive tool, so it never reaches the chat's `canUseTool`, which denies
  everything but `AskUserQuestion`.
- **The tool's description carries the whole add rule** (new). A session keeps the instructions of its first turn,
  so a chat from before this change still says "Never change anything" and "the person presses Make it an idea".
  The description goes with every turn. It says that your ask in words permits this one change, one call per idea,
  and that the reply names each idea added or refused. So old and new chats add alike.
- **Make it phases skips ideas already made** (extends). `roles/phases-draft.md` gets the rule `idea-draft.md` has.
  Both drafts already receive "Ideas already made from this chat", from `cardsFromChat`, which lists tool adds too.

## Goals

- Add ideas from a project chat in the flow of the talk, with no form.
- Give each card the same copy of the chat, link and note that Make it an idea gives.
- Keep the chat from adding ideas you didn't ask for.

## Non-goals

- Chats in a card's lanes: only the project chat gets the tool.
- A picker or form before the add. You edit an idea on the Ideas page afterwards.
- The chat offering ideas, or asking whether to add one.
- Waits for, and starting a card. Use the Ideas page or Make it an idea for those.
- Changing or deleting ideas, and ideas in another project than the chat's own.

## Design

### The tool

`HIVE_TOOLS.add_idea` in `sessions/hiveTools.ts`:

- **Shape:** `title`, "A short name for the card, a few words". `text`, "A few sentences: the problem, and what to do
  about it, in the person's own words where you can. No sections, no lists of requirements, no design". These are
  the words `roles/idea-draft.md` uses, so both ways of making an idea give the same kind of text.
- **Description:** It carries the whole add rule, since every turn sends it and a chat keeps the instructions of
  its first turn. It says:
  - It adds one idea to this project's Ideas lane, as a new card that carries a copy of this chat.
  - Call it only when the person asks in words to add something as an idea. Their ask permits this one change,
    whatever your instructions say about changing nothing or about Make it an idea.
  - Call it once for each idea they name. Never offer an idea, and never ask whether to add one.
  - It sets no Waits for and starts nothing. It answers with the card it added, or why it added none.
  - After the calls, your reply names each idea added and each idea refused.

`HiveTools` in `sessions/types.ts` gets `addIdea?(input: { title: string; text: string }): Promise<string>`.
`hiveToolList` and `hiveToolNames` in `sessions/sdkRunner.ts` get its branch, as for the other four. `describeTool`
gets `mcp__hive__add_idea` → "adding an idea…", the chat's activity line.

### The chat's side (`chats/index.ts`)

- `ProjectChatsDeps` gets `addIdea?: (chatId: string, title: string, text: string) => CardSummary`. Without it,
  as in tests that build `ProjectChats` alone, the chat is offered no tool.
- `startTurn` passes `hiveTools` built from `ROLE_TURNS["project-chat"].tools`, on every turn. The handler closes
  over the turn's `draft`:
  - **A draft turn:** "Not added: this turn drafts for the person's form. Your report is the whole answer."
  - **A chat being deleted, or gone:** "Not added: the chat is being deleted."
  - **Otherwise** it calls `deps.addIdea`. Success answers "Added the idea “<title>” to the Ideas lane of
    <project>." An `HttpError` answers "Not added: <its message>", such as "Give the idea a title first."
- A Stop doesn't undo an add that already ran.

### The hive's side (`hive.ts`)

`Hive.addIdeaFromChat(chatId, title, text)`:

1. It reads the chat (404 "No such chat." when it's gone) and takes its `projectId`.
2. It runs `checkIdeaAdd` with a flag that skips the `START_OR_CLOSE` refusal. So the project must exist and not be
   in removal, and the title and text must not be empty.
3. It runs `writeIdea` in a transaction, with `fromChat` set and no Waits for. It doesn't touch `chats.draft`.
4. It calls `emitCard(id)`, then `deps.chats?.ideaMade(chatId, title.trim(), id)`. That writes the "Made an idea"
   note with its card link, as today.

`writeIdea` copies the chat's messages as they stand at the call: your message that asked, and the chat's text
before the call. The chat's reply after the call isn't in the copy. `refineFirstMessage` already tells the product
owner that the chat may cover other ideas, and that the card is only its title and idea.

`ROLE_TURNS` changes the comment above the two drafts, which says the chat gets nothing beyond its file.

### Wiring (`server.ts`)

`ProjectChats` is made before `Hive`, so `server.ts` passes a closure:
`addIdea: (chatId, title, text) => hive.addIdeaFromChat(chatId, title, text)`. It runs only during a turn, after
`hive` exists.

### Role text

- **`roles/project-chat.md`:**
  - "Never change anything" becomes: never change a file or the repo. The one change you may make is an idea,
    through `add_idea`.
  - In the last paragraph, only its first two sentences change. They become: add ideas only when the person asks in
    words. Call `add_idea` once for each idea they name. Never offer an idea, and never ask whether to add one. When
    it's unclear which points they mean, ask with `AskUserQuestion`. After the adds, say in your reply which ideas
    you added, and any the tool refused. The paragraph's last sentence stays as it is: "Keep replies short, and
    name the files you mean by their paths."
- **`roles/phases-draft.md`** gets idea-draft's rule: list phases other than the ideas already made from this chat,
  unless the talk since then asks for one again. You can set the first phase's Waits for to such a card in the form.

### Docs

- **`docs/CONCEPT.md`, Project chat:** "changes nothing" becomes "changes nothing in it". A new sentence says: ask it
  in words to add an idea, and it adds each one to the project's Ideas cell at once, with a "Made an idea" line that
  links to the card. It adds only when you ask, sets no Waits for and starts nothing.
- **`PRODUCT.md`, Product Purpose:** one sentence says an idea can also come out of a project chat, which adds it
  when asked.
- **`docs/ARCHITECTURE.md`:** the Roles table's `project-chat` row says "Nothing in the repo; adds ideas to its
  project through `add_idea` when the person asks". The `ROLE_TURNS` bullet names the chat's tool and says that
  `ProjectChats` binds it. `docs/architecture/parts.md`'s Project chats row says it too.
- **Changelog:** `docs/changelog/2026-12-08-project-chat-adds-ideas.md`. It cites `2026-11-28-project-chat`, the
  rejected `draft_idea` tool, and why this tool differs.

## Open questions

- **Q:** Should `add_idea` refuse a title the same chat already added? **Default:** no. The session sees its own
  earlier adds in its history, and you delete a repeat on the Ideas page.
- **Q:** The session never sees an idea made with the form, since a "Made an idea" note doesn't reach it. Should it
  hear of those, so that "add the rest" can't repeat one? **Default:** no. Your words name what to add.
- **Q:** Should the note tell a chat add from a form add, such as "The chat made an idea"? **Default:** no. The same
  "Made an idea" words, as the brief asks.

## Alternatives considered

- **One call with a list of ideas.** Atomic, but one bad entry fails the lot, and the answer gets longer. Rejected
  for one idea per call.
- **The tool opens the draft form, filled.** That is Make it an idea with extra steps, and you chose to add at once.
- **Offer the tool on chat turns only, not on draft turns.** It changes the tool list from turn to turn, which costs
  the prompt cache. Rejected for a refusal in text.
- **The new rules for new chats only.** An old chat could refuse and name Make it an idea. You chose the rule in the
  tool's description instead.
- **The add rule at the top of each chat message,** as `sayWaiting()` does for Chat about this. It makes every
  message longer. You chose the rule in the tool's description instead.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** One code path: the tool definition, the runner's wiring, the chat's binding, then
  `Hive.addIdeaFromChat`. Each edit builds on the last. The role text and the docs are a few sentences that must
  match the final tool wording, so no chunk is worth a handoff.
