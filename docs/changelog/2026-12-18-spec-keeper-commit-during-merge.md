# Spec keeper's skipped commit during a merge gets a note

A keeper turn that ends while Build's merge of main is unfinished still skips its `Spec keeper: <title>` commit. When
the spec then has a change that isn't committed, Build's chat now gets one Hive note: "The spec keeper's change to the
spec isn't committed: the merge of main is unfinished. It goes in with the merge commit or the next checkpoint."

## Detail
- Closes the item `2026-12-16-no-git-without-a-worktree` left open in `docs/CLAUDE_TODO.md`.
- The check is `diffFile(worktree, "HEAD", specPath)` inside `commitSpecChange`. It reads git, not what the turn did:
  no new `GitService` method and no spec snapshot stored at the turn's start.
- A second keeper turn in the same merge (your answers after the blocked build's turn) repeats the note while the first
  turn's change is still uncommitted. The note is still true then.
- A failed diff throws a `GitError`, which the function's existing `catch` turns into its own note ("couldn't be
  committed … It goes in with the next checkpoint.").
- The note always lands in Build's chat: a card with an unfinished merge never leaves Build, since the done report is
  refused and Park and Back to Spec abort the merge first.
- Rejected committing the spec during the merge: git refuses a one-file commit then, and finishing the merge is the
  developer's work.
- Verification: two tests in `src/keeper.test.ts`, "a blocked build" › "during an unfinished merge of main", make a real
  conflict on `app.txt` in the throwaway repo. The how-to-verify run in the real app was not done here.
