# Build never runs git without a worktree

Build's start refuses a card with no worktree, and the git service refuses to run git without a folder. Today
`startDeveloper` in `hive.ts` calls `mergeMain(card.worktreePath!, base.ref)` with no check. `git()` in
`git/index.ts` then passes `cwd: null` to `execFile`, and git runs in the hive process's own folder. On 2026-12-15
a Retry on a seeded Build card, in a card's app that ran from the card's worktree, merged the real repo's main
there and stopped on a conflict in `docs/CONCEPT.md`. Two guards close this: one in Build's start and its Retry, with an
error line and Retry, and one in each of the five private `git()` helpers in `packages/backend/src/git/`. Then the other
35 `card.worktreePath!` callers in `hive.ts` fail with an error instead of running git in the wrong repo.

## Outcome

**What you get:**

- A Build card with no worktree ends its start with "Build couldn't start: the card has no worktree." and Retry.
  It runs no git: no fetch, no merge.
- Any git call through the git service (`packages/backend/src/git/`) without a folder fails with "git has no folder
  to run in". It never runs git in the hive's own folder.

**How to verify:**

- Give a Build card no worktree (a seeded card, or `worktreePath` set to null), with or without an earlier developer
  turn, then press Retry. The chat ends with
  "Build couldn't start: the card has no worktree." and Retry. `git status` and `git log -1` in the hive's own folder
  show the same as before the press.
- Press Retry again: the same line comes back, and no developer turn starts.
- A Build card with a worktree starts as before: the merge note, then the developer's turn.

## The result

- **What:** Build's start and the git service refuse to run git for a card with no worktree. Build ends with an
  error line and Retry instead.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Where Build's check lives** (extends). In two places. First, in the Build branch of `retry()` (`hive.ts`),
  before its three paths: a stored report's `finishBuild`, a fresh `startDeveloper`, and the re-send of the
  developer's stored `lastMessage` through `startTurn`. Without it, the re-send starts a full-access developer
  session with `cwd: null`, which can edit files and run git in the hive's own folder. Second, in `startDeveloper`,
  after the developer's `lastMessage` is cleared and before the setup wait, for its other callers (sign-off, the
  plan's end, Check's and the keeper's send-backs, Resume). So it comes before `mainBase` (a fetch in the project)
  and `mergeMain`.
- **The error line** (reuses). In `startDeveloper`, the check throws `new Error("the card has no worktree.")` inside
  the existing `try`. The existing `catch` writes "Build couldn't start: …" with `["retry"]`. In `retry()`, the
  check adds the same line with `addError(cardId, "build", …, ["retry"])` and returns. No new lane action.
- **The guard in `git()`** (extends). `git()` in `git/index.ts` throws `GitError("git has no folder to run in")`
  when `cwd` is empty, null or undefined, before `execFile`. It follows the `ENOENT` throw already there: a fault
  in the call, not git's own failure, so it doesn't come back as `ok: false`.
- **The same guard in the four sibling helpers** (extends, beyond the brief). `git/ship.ts`, `git/record.ts`,
  `git/rulebook.ts` and `git/localFiles.ts` each have their own private `git()`. The brief names only
  `git/index.ts`, but `discardChanges` in `ship.ts` runs `reset`, `checkout -- .` and `clean -fdq` on its folder.
  With a null worktree it would wipe your uncommitted work in the hive's folder. One exported function in
  `git/index.ts`, `needFolder(cwd)`, does the check, and all five helpers call it first.
- **Tests that can't hurt the real repo** (new). The guard's test uses a read-only call (`headCommit`). Without the
  guard, that test would only read the test process's folder, never change it. The hive test hands `Hive` a git
  service whose `mainBase` and `mergeMain` are spies, so a missing check calls a spy, not git.
- **The TODO entry** (extends). "Build runs git in the hive's own folder for a card with no worktree" leaves
  `docs/CLAUDE_TODO.md`. A shorter entry keeps its out-of-scope part: `commitSpecChange` skips the spec keeper's
  commit without a note while a merge is open.

## Non-goals

- The `commitSpecChange` fault from the same TODO entry.
- Null checks with their own error lines at the other `card.worktreePath!` call sites. They now fail with the
  guard's `GitError` in their own lane's error line.
- A session started with `cwd: null` in any lane but Build's Retry. That is the session runner, not git.
- The two git helpers outside `packages/backend/src/git/`. `gitOk` in `preview/localData.ts` runs only `ls-files` and
  `check-ignore`, which change nothing. `git()` in `restart/git.ts` runs in the hive's own checkout on purpose.
- Seeded Build cards with a worktree, and any change to the page.

## Design

**Build's start.** In `startDeveloper` (`hive.ts`), right after
`if (existing) this.db.updateSession(existing.id, { lastMessage: null });`, add:

```ts
if (!entering.worktreePath) throw new Error("the card has no worktree.");
```

The servers' stop before it already skips a card with no worktree (`stopCardServers` returns early). The setup
wait after it never runs for such a card, since it tests `entering.worktreePath` too. The `catch` adds the error
line, and `finally` ends the working state as for any failed start.

**Build's Retry.** In `retry()` (`hive.ts`), the first line inside `if (card.lane === "build")`, before the
`card.build` test:

```ts
if (!card.worktreePath) return this.addError(cardId, "build", "Build couldn't start: the card has no worktree.", ["retry"]);
```

No `finishBuild`, no `startDeveloper` and no `startTurn` runs, so no session starts and no git runs.

**The git guard.** In `git/index.ts`:

```ts
/** Refuses a call with no folder: git would run in the hive process's own folder. */
export function needFolder(cwd: string | null | undefined): asserts cwd is string {
  if (!cwd) throw new GitError("git has no folder to run in");
}
```

Each of the five private `git()` helpers calls `needFolder(cwd)` as its first line, outside its own
`try`/`catch`, so the throw isn't turned into `ok: false`. `ship.ts`, `rulebook.ts` and `localFiles.ts` import it
from `./index`; `record.ts` already imports `GitError` from there. Today every call passes a path variable (`root`,
`worktree`, `dir`, `path`, `where.path`), so no caller relies on an empty `cwd`.

**Docs.** `docs/architecture/git.md`, row "Build starts", gets one sentence: "A card with no worktree runs no git:
Build ends with an error line and Retry." A changelog entry, `docs/changelog/2026-12-16-no-git-without-a-worktree.md`,
records the fix and the seeded-card incident in its Detail.

**Tests.**

- `git/index.test.ts`: `headCommit(null)`, `headCommit(undefined)` and `headCommit("")` reject with a `GitError`
  whose message is "git has no folder to run in". `worktreeStatus("")` (`ship.ts`), `blobAt("", "HEAD", "x")`
  (`rulebook.ts`) and `listLocalFiles("")` (`localFiles.ts`) reject the same way. All four are read-only. `record.ts`
  has no read-only export, so its guard gets no test of its own.
- `build.test.ts`: a Build card whose `worktreePath` is null gets the error line with `["retry"]`, no developer
  turn, and no call to the `mainBase` or `mergeMain` spies. A Retry gives the same.
- `build.test.ts`: a Build card with no worktree whose developer has a stored `lastMessage` gets the same line on
  Retry, and the fake runner starts no turn.

## Open questions

- **Q:** Should Build's line also offer Back to Spec, since Retry can't fix a missing worktree? **Default:** no. A
  card with no worktree comes only from seeded data or a broken state, and the brief asks for Retry only.

## Alternatives considered

- **Guard only `git/index.ts`, as the brief says.** Rejected: `ship.ts`'s `discardChanges` and `switchWorktree`
  would still run in the hive's folder, and they change files.
- **Refuse in `startTurn`, in every lane.** Rejected: it widens the card from git to the session runner. The check
  in Build's Retry closes the path that caused the incident.
- **Keep the re-send gap and name it in the Outcome.** Rejected: the re-sent developer session can do the same
  damage this card exists to stop.
- **A null check with its own line at each of the 35 call sites.** Out of scope; the guard makes them fail safe,
  and a per-lane line can come later where one is worth it.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Seven small source edits and their tests, on one thread, with the design settled
  here. Nothing in it needs to interpret a `(new)` or `(diverges)` decision beyond the test setup above.
