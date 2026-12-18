# Spec keeper commit during merge

After each spec keeper turn, `commitSpecChange` in `packages/backend/src/hive.ts` commits the spec alone as
`Spec keeper: <title>`. While the worktree has an unfinished merge of main, git refuses that one-file commit, so the
function returns early and says nothing. This card keeps the skip and adds one Hive note to the lane's chat when the
skip leaves a spec change uncommitted. The check reuses `diffFile(worktree, "HEAD", specPath)`.

## Outcome

**What you get:**

- A keeper turn that ends during an unfinished merge, with a spec change that isn't committed, adds one Hive note to
  the card's chat: "The spec keeper's change to the spec isn't committed: the merge of main is unfinished. It goes in
  with the merge commit or the next checkpoint."
- A keeper turn during a merge that leaves the spec as committed adds no note.
- The skip itself is unchanged: no commit attempt, no error line, no Retry.

**How to verify:**

- Let the card's branch and main change the same line, so Build's merge stops on a conflict. Let the developer report
  blocked, and let the keeper edit the spec. Build's chat shows the note. The branch's last commit is not
  `Spec keeper: <title>`, and `git status` shows the spec file as changed.
- Do the same, but let the keeper judge without an edit to the spec. Build's chat shows no such note.
- `npm test` and `npm run typecheck` pass in `packages/backend`.

## The result

- **What:** The hive app, with the new note in Build's chat.
- **Goes to:** The app, on main when the card lands.
- **Steps outside the repo:** none.

## Key decisions

- **Where the check lives** (extends). Inside `commitSpecChange`, in the branch that already returns on
  `mergeInProgress`. Both callers, `onKeeperEnded` and `onAnswersEnded`, get the note with no change of their own.
- **How "changed" is found** (reuses). `this.deps.git.diffFile(card.worktreePath, "HEAD", card.specPath)`, which the
  amendment diffs already use. A non-empty diff means the spec has a change that isn't committed. No new
  `GitService` method, and no spec snapshot stored at the turn's start.
- **A note, not an error** (reuses). `addNote(cardId, card.lane, …)`, as the function's `catch` already does. The note
  has no actions and changes no card state.
- **A failed diff check** (reuses). `diffFile` throws a `GitError` on a git failure. The existing `catch` takes it and
  adds its own note, "couldn't be committed … It goes in with the next checkpoint." That note is still true here.

## Non-goals

- Committing the spec during the merge, or finishing the merge for the developer.
- The other git failure in `commitSpecChange`: its `catch` already adds a note.
- Unfinished merges outside the keeper's commit, such as Build's done report or Park.

## Design

### The change

```ts
if (await this.deps.git.mergeInProgress(card.worktreePath)) {
  if (await this.deps.git.diffFile(card.worktreePath, "HEAD", card.specPath)) {
    this.addNote(cardId, card.lane,
      "The spec keeper's change to the spec isn't committed: the merge of main is unfinished. " +
      "It goes in with the merge commit or the next checkpoint.");
  }
  return;
}
```

The call stays inside the existing `try`. The function's doc comment adds one clause: the hive says so in a note.

### Where the note shows

A card with an unfinished merge never leaves Build: `laneAfterBuild("done", true)` refuses the done report, and Park
and Back to Spec abort the merge first. So the note always lands in Build's chat. It comes from the keeper turn of a
blocked build (`onKeeperEnded`, kind `blocking`), or from your answers to that turn's question (`onAnswersEnded`). In
both, the note comes before the keeper's own result lines, because `commitSpecChange` runs first.

### Tests

Two tests in `packages/backend/src/keeper.test.ts`, under "a blocked build". They make a real conflict in the
throwaway repo, as `build.test.ts` "aborts an unfinished merge of main" does: the card's worktree and the repo's main
each commit a different `app.txt` before the planner ends. `inBuild()` needs a hook to run that step before the
planner's report. One test edits the spec and expects the note, an uncommitted spec and an unfinished merge. The
other edits nothing and expects no note.

### Docs

- `docs/architecture/spec-keeper-and-review-gate.md`, the "After each keeper turn" bullet: add that a Hive note in
  the lane's chat says so when the spec has a change that isn't committed.
- A new entry, `docs/changelog/2026-12-18-spec-keeper-commit-during-merge.md`. Its `## Detail` cites
  `2026-12-16-no-git-without-a-worktree`, which left this item open.
- Remove the item "The spec keeper's commit is skipped without a note while a merge is open" from
  `docs/CLAUDE_TODO.md`.

## Open questions

- **Q:** Two keeper turns can run during one merge: the blocked build's turn, then your answers. The second turn may
  leave the spec as it found it, with the first turn's change still uncommitted. Does it repeat the note?
  **Default:** yes. The check reads git, not what the turn did, and the note is still true. The case needs a keeper
  that edits the spec in a turn that also asks you, which is rare.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One function, two tests on one code path and three doc lines. The design settles
  every choice, so nothing needs Opus-level judgment.
