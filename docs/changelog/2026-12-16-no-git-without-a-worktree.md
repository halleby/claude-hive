# No git without a worktree

Build's start and its Retry refuse a card with no worktree: the chat ends with "Build couldn't start: the card has no
worktree." and Retry, and no fetch, merge or developer turn runs. Every git call through `packages/backend/src/git/`
without a folder now fails with "git has no folder to run in", so git never runs in the hive process's own folder.

## Detail
- The incident: on 2026-12-15 a Retry on a seeded Build card, which has no worktree, ran in a card's app that ran
  from the card's worktree. `mergeMain(card.worktreePath!, …)` passed `cwd: null` to `execFile`, so `git merge main`
  merged the real repo's local main there and stopped on a conflict in `docs/CONCEPT.md`.
- Build's Retry checks first, before its three paths: a stored report's `finishBuild`, a fresh `startDeveloper`, and
  the re-send of the developer's stored `lastMessage`. The re-send would start a full-access developer session with
  `cwd: null`, which can edit files and run git in the hive's folder.
- `needFolder(cwd)` in `git/index.ts` guards all five private `git()` helpers: `index.ts`, `ship.ts`, `record.ts`,
  `rulebook.ts` and `localFiles.ts`. It throws outside each helper's `try`, so the refusal is a `GitError`, never
  `ok: false`. `discardChanges` in `ship.ts` runs `reset`, `checkout -- .` and `clean -fdq`, which would wipe your
  uncommitted work in the hive's folder.
- The other `card.worktreePath!` callers in `hive.ts` have no line of their own. They now fail with the guard's
  `GitError` in their own lane's error line.
- Not guarded: `gitOk` in `preview/localData.ts` (`ls-files` and `check-ignore` only, which change nothing) and
  `git()` in `restart/git.ts`, which runs in the hive's own checkout on purpose.
- Not changed: a session started with `cwd: null` in any lane but Build's Retry. That is the session runner, not git.
- Rejected Back to Spec on the line: a card with no worktree comes only from seeded data or a broken state.
- Still open: `commitSpecChange` skips the spec keeper's commit without a note while a merge is open. It stays in
  `docs/CLAUDE_TODO.md`.
- Verification: the tests use read-only git calls and spies for `mainBase` and `mergeMain`, so a missing check never
  changes the real repo. `record.ts` has no read-only export, so its guard has no test of its own.
