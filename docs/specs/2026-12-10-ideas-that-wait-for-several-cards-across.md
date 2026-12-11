# Ideas that wait for several cards, across projects

An idea can wait for one card, in its own project. In clau-apps, ideas build on cards in other repos, often on two or
more. With this change, an idea holds a list of cards from any project. Start is refused until all of them are on main.
The card stores the list as JSON in a new column. Every place that reads the one link reads the list instead. Delete
still takes the waiting ideas of the card's own project. An idea in another project stays, and loses only that wait.

This extends `docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md`. What that spec says still holds where
this one is silent.

## Outcome

**What you get:**

- **Waits for** is a searchable list where you tick cards from any project, in all five places that have it today.
- The tile, the Ideas page and the card page list what an idea waits for. A card from another project shows its
  project. Start's reason names every card still missing.
- When the last card lands, the idea joins Home once, as "Ideas · ready". Its product owner reads every earlier card's
  spec and your Try it feedback, also from another repo.
- You delete a card that isn't on main, or remove its project. Ideas in other projects stay, without that wait.

**How to verify:**

- Edit an idea, open **Waits for**, tick one card of its own project and two of other projects, and save. The tile and
  the Ideas page say "Waits for 3 cards" and list them, two with their project. Start is greyed, and its reason names
  all three.
- Take an idea that waits for two cards, one of them on main already. Land the other, or remove it in Edit. The idea
  joins Home as "Ideas · ready", with Start and one notification.
- Let idea A wait for idea B in another project. In B's list, A is greyed with "waits for this idea".
- Take a card in Build that an idea of its project waits for, and an idea of another project too. Press Delete card. The
  question names the first idea as deleted and the second as staying. After Delete, the second idea no longer waits.
- Start a ready idea that waited for cards in two projects. Its first message, on the Sessions page, names each card
  with its spec and your feedback.

## The result

- **What:** The app
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The list is JSON in a new column, `cards.waits`** (new). `CardRow.waitsFor` becomes `string[]`. Adding the column
  copies each `waits_for` into it, so today's waits hold. The hive no longer reads `waits_for`, but keeps it. If the
  update fails, the old version still finds its links there.
- **A missing card still means one that landed** (extends). `HiveDb.deleteCards` takes a deleted card that isn't on main
  out of every other card's list, in the same transaction. Delete card and Remove project both go through it, so no path
  can leave an idea ready by mistake.
- **Delete takes ideas of the card's own project only** (extends). It never takes an idea that waits only through another
  project's idea, since that idea stays. One shared function, `deletedWith`, says which ideas
  go and which lose a wait. `deleteCard`, the card page, the Ideas page and the Board all read it.
- **An idea turns ready in four ways** (extends). The last card lands, you edit the list, you delete a card, or you
  remove a project. Each restarts `waiting_since` only when the idea turns ready, so Home and the Notifier see one wait.
- **`waitsFor` is a list in the API** (breaking). Both bodies and summaries change. Only the hive's own page calls it, and
  open pages reload onto the new version.
- **A custom picker replaces the `<select>`** (new). A native select can't tick several cards or be searched.
- **Enter in the picker's search field does nothing** (diverges). One-line fields keep the browser's Enter, which here
  would save the idea by accident.
- **Existing tests change** (breaking). See Existing tests.

## Goals

- The hive holds an idea back until everything it builds on is on main, also across repos.
- One idea shows its whole list of waits, and each card shows who waits for it.

## Non-goals

- Starting an idea by itself when its cards land.
- A different Delete inside one project.
- The planner naming another project's card, or `add_idea` setting Waits for.
- Waiting for something that isn't a card in the hive.

## Design

The look is the kept mockup, `docs/mockups/an-idea-here-in-hive-can-depend-on-anoth-f1cc7c/index.html`. Its pages follow
its top bar: Ideas page, New idea, Board, the idea's card, After Start, a card it waits for, and Home.

### The list

In `packages/shared/src/waits.ts`:

- **`WaitLink`** gains `project: { id, name, color, icon } | null`, null when the card is gone. `CardSummary.waitsFor`
  and `LaneActionInput.waitsFor` become `WaitLink[]`, empty for none.
- **`waitsLeft(links)`** gives the links that still wait. An idea is ready when it has links and none is left.
- **`startWaitReason(titles)`** reads "Start waits until “A”, “B” and “C” are on main.", and "is" for one card.
- **`waitingChain`** follows every link, in all projects. `ChainEntry` gains `project`.
- **`deletedWith(cardId, cards)`** gives `{ goes, stays }`, both empty for a card on main.
  - **`goes`** is each idea of the card's own project that waits for the card, or for an idea already in `goes`. It
    follows links only through ideas of that project, and stops at an idea of another project.
  - **`stays`** is each idea of another project that waits for the card, or for an idea in `goes`.
  - An idea that waits only through an idea in `stays` is in neither group, and keeps its whole list. Example: A is in
    project 1, B in project 2 waits for A, and C in project 1 waits for B. Deleting A takes neither B nor C. B loses
    its wait, and C still waits for B.

The server sorts the links: cards not on main first, then the idea's own project first, then Home's order. A summary, the
409 and the page all use that order.

The database finds the cards that name a card with SQLite's `json_each`. `emitCard` sends them, as today. Landing
(`finishLanding`, `finishLandingOwed`) restarts `waiting_since` only for the ideas whose list is now all on main.

### Choosing the cards

`waitsFor` is an array of card ids in `POST /api/cards`, `PATCH /api/cards/:id` and `POST /api/chats/:id/phases`. The
hive drops duplicates. Anything but an array of strings gets 400. On an edit, leaving it out keeps the list, and an
empty list clears it. `start` with a list that isn't empty is refused, as today.

`waitPickRefusal` checks each added card on its own, over every project. It loses its "own project" refusal. The other
three stay: gone, on main already, and "That would make the ideas wait for each other.". With two or more cards in the
request, the reason starts with the card's title. A card already in the saved list is never refused.

`GET /api/projects/:id/wait-options` lists cards of every project, whatever the Projects filter shows. The idea's own
project comes first, then the rest in Home's order. Each option gains `project`. The idea's saved cards stay listed once
they're on main.

`WaitsForPicker` has two forms:

- **Closed:** one row per picked card, with its project when that's another one, its lane or "on main", and **Remove**.
  The last row opens the list. It reads "Add a card", or "Nothing" with no card picked.
- **Open:** a search field over the cards, grouped by project, with a checkbox each. The search matches a card's title or
  a project's name. A card that would make a loop is greyed, with "waits for this idea". The foot says "2 cards picked",
  with **Done**.

The note under it says what Start waits for, in the mockup's words. Esc closes the open list and nothing around it. On
the desktop, opening it puts the cursor in the search field. In New idea, the picks stay when you change the project. In
Make it phases, phase 1 takes a list, and each later phase waits for the one before it.

### Where it shows

- **Tile:** "Waits for", or "Waits for 3 cards · 1 on main", over a list. Each line has the title, its project when
  that's another one, and its lane or "on main" at the right edge.
- **Ideas page:** the same list. One card stays a single line.
- **Card page, in Ideas:** the line under the lanes only counts several cards, since the Waits for field lists them.
- **Card page, after Start:** "Waited for", then each card in one run. Deleted cards are left out.
- **A card that ideas wait for:** "Waiting for this card", with each idea, its project and "2 more after them". An idea
  that itself waits shows this line too, under its own. Today it hides it.
- **Ready:** "All 3 cards it waited for are on main", and "Both cards" for two. One card reads as today.
- **Home:** "All 3 cards it waited for are on main. Start it when you're ready."
- **A deleted card that had landed** reads "A deleted card", on main, inside a list.

### Delete and Remove project

`DELETE /api/cards/:id?also=` must name exactly `goes`. The server doesn't check `stays`, since those ideas lose no work.
The question lists both groups, in the mockup's words: "This idea waits for it, and is deleted too:" and "This idea in
another project stays, and no longer waits for it:". `CardDetail` and `ProjectIdea` carry `deletedWith`'s answer. The
Board works it out from all its cards, the hidden projects' too.

An idea whose wait was removed is sent to the page. When the rest of its list is on main, it's ready. When nothing is
left, it's a plain idea, and doesn't join Home. Cards of a removed project that were on main still read as on main.

### The product owner's first message

`earlierCard` becomes `earlierCards`, one paragraph for each card that still exists. A card of the idea's own project
reads as today. For a card of another project, the paragraph names the project and gives the command that reads its
spec: `git -C "<repo>" show <landed commit>:<specPath>`. That works whatever state the other checkout is in. A card with
no stored landing gets the file's full path instead. The paragraph says not to change that repo.

### Existing tests

The type change breaks test fixtures that name the one link, in about 40 files. The person agreed on 2026-12-11 that
the build may:

- change `waitsFor: null`, one id or one link to the list form, in fixtures and assertions;
- rewrite the two assertions in `waits.test.ts` that another project's card is refused, to assert that it's allowed;
- rewrite tests of the `<select>` and of the one-card words, to assert the same behaviour in the new form.

No test is skipped or weakened. The developer's report lists every test it changed. Any other existing test that breaks
still needs your yes.

### Docs

- **`docs/CONCEPT.md`:** Ideas that wait, Project (Removing), Worktrees (Deleting a card), Home, and Out of Scope, which
  loses "Waiting for several cards".
- **`docs/architecture/`:** `api.md`, `card-moves.md` and `data-model.md`.
- **`docs/DESIGN-PRINCIPLES.md`:** the project mark's places gain Waits for (`sm`), and Keys gains the search field.
- **A changelog entry,** `docs/changelog/2026-12-10-ideas-wait-for-several-cards.md`.

## Open questions

- **Q:** The planner names a card, and you press Park. Does that card replace the idea's list, or join it?
  **Default:** it joins. The earlier cards are on main, and the product owner reads them again on the new start.
- **Q:** Should Remove project's question name the ideas in other projects that lose a wait? **Default:** no. The brief
  doesn't ask for it, and the ideas stay.

## Alternatives considered

- **A `card_waits` table.** Rejected. Every card read would need a second query or a join, for lists of about three ids.
- **Keeping `waits_for` and storing JSON in it.** Rejected. If the update fails, the old version reads the JSON as a
  missing card, and every waiting idea turns ready.
- **The spec's text inside the first message.** Rejected. Three specs are about 500 lines, and the product owner can read
  what it needs.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead settles the types in `packages/shared`, then builds the backend and
  writes the docs. In parallel, one subagent builds `packages/frontend` from the mockup, with its tests and fixtures.
- **Opus 5.5 lead, Sonnet 5.5 for the frontend.** The lead holds the delete and readiness rules, where a mistake loses
  an idea or starts one early. The frontend follows a mockup and settled types.
