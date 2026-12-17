# Land on main is Ship's approval

Four architecture docs say the push at Ship is a `PendingItem` of kind `approve`, which Home lists. The code has no
such kind. Home lists a Ship card as "Ready to land on main." (`board/forYou.ts`), and Land on main asks first there.
`docs/CONCEPT.md` (Ship, step 1) already calls that press the approval. In Refine the person chose the code's way. This
card changes only docs: the architecture docs stop naming an Approve item, and the owed follow-up goes.

## Outcome

**What you get:**

- The architecture docs say Land on main is Ship's approval, and list no `approve` kind for `PendingItem`.
- `questions-and-permissions.md` says a passed-on permission is a `permission` item in every lane, as the code does.
- "Ship's Approve item isn't built" is gone from `docs/CLAUDE_TODO.md`, and a changelog entry records the decision.

**How to verify:**

- Search `docs/architecture/` for "Approve item" and for "approve" (any case): no hit names an Approve item or kind.
- Read `docs/architecture/data-model.md`'s `PendingItem` row: its kinds are question / permission / severe / loop.
- Open `docs/CLAUDE_TODO.md`: the Approve item is gone, and the other items are unchanged.
- Open `docs/changelog/2026-12-16-land-on-main-is-ship-s-approval.md`: it cites `2026-11-27-for-you`.

## The result

- **What:** The architecture docs say Land on main is Ship's approval, and no `approve` item exists.
- **Goes to:** `docs/architecture/`
- **Steps outside the repo:** none.

## Key decisions

- **The code is right** (reuses). Land on main, which asks first on Home, stays Ship's approval. The docs change, and
  no code changes. The person chose this in Refine.
- **Permissions in every lane** (extends). `Hive.canUseTool` makes a `permission` item in any lane, and Home lists it as
  "Allow <tool>?". The docs say so in `questions-and-permissions.md` and in `data-model.md`'s `PendingItem` row. The
  brief named only the first; the second says the same fact, so the two docs agree.
- **Restarts name questions only** (extends). `restarts-and-long-waits.md` says "A question waiting for you", not "a
  question or permission". `Hive.answer` starts a new turn for a late answer to a question only. A late answer to a
  permission starts no turn.
- **api.md names the permission's answer** (extends). The `POST /api/for-you/:itemId` row says `allow { allow }` in
  place of "approve", since `Hive.answer` refuses a permission's answer without `allow`.
- **The old changelog entry stays** (reuses). `2026-11-27-for-you` says "The docs are right". The new entry cites its
  slug and records the reverse. CLAUDE.md forbids editing or moving an entry.

## Non-goals

- Any code change: Home's Ship entry and Land on main stay as they are.
- The `severe` and `loop` kinds, and api.md's "decide", which belong to them. The code lacks those too.
- The project rule that turns Ship's approval off (`CONCEPT.md`, Ship, step 1).
- Old specs, such as `docs/specs/2026-11-27-for-you.md`. They stay as written.

## Design

Six files change. Each edit is one line or one item.

- **`docs/architecture/data-model.md`, line 17.** The `PendingItem` row's kinds become `(question / permission /
  severe / loop)`. The sentence "`permission` is a request auto mode passed on in a chat lane." becomes "`permission`
  is a request auto mode passed on, in any lane."
- **`docs/architecture/questions-and-permissions.md`, line 10.** The bullet becomes: "**A permission request auto mode
  passes on** to `canUseTool` instead of deciding becomes a `permission` item on the card page, in every lane, and
  Home lists it. None was passed on in our tests. Ship has no item of its own: Land on main is its approval, and it
  asks first on Home." It cites the new changelog entry.
- **`docs/architecture/restarts-and-long-waits.md`, line 9.** "A question or Approve item waiting for you" becomes "A
  question waiting for you". The rest of the bullet stays.
- **`docs/architecture/api.md`, line 49.** The row becomes "Answer { answers, signoff? }, allow { allow }, decide, or
  chat about { chat }".
- **`docs/CLAUDE_TODO.md`, lines 15–17.** The item "Ship's Approve item isn't built" is deleted. The other items stay.
- **`docs/changelog/2026-12-16-land-on-main-is-ship-s-approval.md`,** new. The lead says Land on main is Ship's
  approval, no `approve` kind exists, and a passed-on permission is a `permission` item in every lane. `## Detail`
  cites `2026-11-27-for-you`, whose Detail called the docs right. It records the rejected option, building the
  `approve` kind, and why: Land on main already asks first on Home. It also says `severe` and `loop` stay listed and
  unbuilt.

None of these files is in the docs CLAUDE.md loads, so the 140,000-character test doesn't move.

## Open questions

- **Q:** Should api.md's "decide" go too, since no code answers it? **Default:** keep it. It belongs to `severe` and
  `loop`, which this card leaves out.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Six doc files, five of them one-line edits this spec spells out. The changelog entry
  needs some judgement, but no design call.
