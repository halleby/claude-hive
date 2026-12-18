# Build needs a worktree check

Build's start no longer runs git for a card that has no worktree. `startDeveloper` in `hive.ts` checks the card's
worktree folder before it brings in main, and refuses with an error line and Retry. Build's Retry checks first, so a
Retry that would re-send an earlier message writes the same line. `startTurn` refuses to start any other card's
session without the worktree, so no session starts in the hive's own folder. The git runners that take a worktree also refuse an empty folder before they spawn git. On 2026-12-15 a Retry
on a seeded Build card ran
`git merge main` in the hive's own folder: `mergeMain(card.worktreePath!, …)` passed `null` as `cwd`, and `execFile`
then runs in the process's folder.

## Outcome

**What you get:**

- A card in Build with no worktree, or with a worktree folder that is gone, stays in Build. Build's start and every
  Retry show "Build couldn't start: the card has no worktree." and Retry in the chat, with or without an earlier
  developer message.
- No Claude session starts for a card without its worktree, in any lane. A reply, a restart's cut-off turn or any
  other session start is refused with "The card has no worktree. Park it to start it fresh."
- No git command runs for that card: no fetch, no merge, no developer turn.
- A git call through `git/index.ts`, `git/ship.ts` or `git/record.ts` that gets no folder fails with an error, and
  never runs in the hive's own folder.

**How to verify:**

- Open a seeded Build card that has no worktree in the card's app, and press Retry. The card stays in Build. The chat
  shows "Build couldn't start: the card has no worktree." with Retry, with or without an earlier developer message.
- Run `git status` in the folder the app runs from. It shows no merge in progress and no new changes.
- Press Retry again. The same line shows again, and the developer gets no turn.
- Press Park on that card. It goes back to Ideas.

## The result

- **What:** The app.
- **Goes to:** The app.
- **Steps outside the repo:** none.

## Key decisions

- **Where Build's check sits** (extends). In two places, as the other signed-off spec for this bug,
  `docs/specs/2026-12-16-build-never-runs-git-without-a-worktree.md`, put them on main. First, in the Build branch of
  `retry()`, before its three paths: a stored report's `finishBuild`, a fresh `startDeveloper`, and the re-send of the
  developer's `lastMessage` through `startTurn`. Second, in `startDeveloper`, after it clears the developer session's
  `lastMessage` and before the setup wait, so before `mainBase` and `mergeMain`. Both use one private test,
  `hasWorktree(card)`: `!!card.worktreePath && existsSync(card.worktreePath)`, so a folder that is gone counts as no
  worktree.
- **The error line** (reuses). `startDeveloper` throws `new Error("the card has no worktree.")` inside its `try`, and
  the existing `catch` writes "Build couldn't start: the card has no worktree." with `["retry"]`. `retry()` writes the
  same line with `addError` and returns. The line has no Park hint: it is the one main's spec and its tests set. No new
  error path and no new lane action.
- **The turn start refuses a card with no worktree** (new). `startTurn` (`hive.ts`) runs `hasWorktree` at its top,
  before its turn row and its state change. It throws `HttpError(409, "The card has no worktree. Park it to start it
  fresh.")`. This covers every role and lane, and every path that passes `cwd: card.worktreePath!` to the runner
  outside Build's Retry: a reply, a restart's cut-off turn. Build's Retry never reaches it, since its own check comes
  first. Callers already report a start that throws: a route answers with the refusal, and a lane's own catch writes
  its "… couldn't start: …" line. The check sits in `startTurn`, not in `SdkRunner.start`: tests run on the fake
  runner, so only `startTurn`'s check is tested.
- **Retry stays, and Park is the way out** (reuses). Retry runs the same check and writes the same line. Park already
  skips the commit and the removal when the folder is missing (`if (worktree && existsSync(worktree))`).
- **`git()` refuses an empty folder** (new). `git/index.ts`'s `git()` throws `GitError(NO_FOLDER)` when `cwd` is null
  or empty, before `execFile`. It throws, as its `ENOENT` case does, and doesn't return `{ ok: false }`: callers read a
  failed result as git's answer (`mergeInProgress` gives false), so a returned failure could pass as "nothing to do".
- **The same check in `git/ship.ts` and `git/record.ts`** (extends). These two files have their own `git()` runner,
  so the guard in `git/index.ts` doesn't cover them. `worktreeStatus`, `discardChanges` and `switchWorktree` in
  `ship.ts` and `recordOnBranch` in `record.ts` run in the card's worktree. With `null`, `discardChanges` would run
  `git checkout -- .` and `git clean -fdq` in the hive's own folder. This goes past the brief, which assumed one guard
  covers every `worktreePath!` call. The person chose all three runners in the Spec chat.
- **One message** (new). `NO_FOLDER = "git has no folder to run in"`, exported once from `git/index.ts` and imported by
  the other two runners.

## Non-goals

- `commitSpecChange` skipping the spec keeper's commit without a note while a merge is open.
- How a seeded card gets a worktree. The seeder keeps making cards without one.
- Checks at each of the other 34 `worktreePath!` calls in `hive.ts`. The runner guards cover their git calls, and
  `startTurn`'s check covers the session `cwd`. Their other uses (`readSpec`, `join`, `rmSync`) are left as they are.
- The committer's session in Ship (`hive.ts`, `runLanding`'s commit message turn). It calls `runner.start` directly,
  not `startTurn`. The landing runs `worktreeStatus` first, whose runner now refuses a null folder.
- The runners in `git/localFiles.ts`, `git/rulebook.ts`, `restart/git.ts` and `preview/localData.ts`. They get the
  project's root, or run read-only commands in a worktree that setup has made.
- A better error for a `cwd` folder that doesn't exist. `git()` still reports it as "git is not installed or not on
  PATH".

## Design

`startDeveloper` (`hive.ts`) gets one check, after `this.db.updateSession(existing.id, { lastMessage: null })` and
before the `entering.worktreePath && …setup…` branch:

```ts
if (!this.hasWorktree(entering)) throw new Error("the card has no worktree.");
```

`retry()` (`hive.ts`) gets the same test as the first line of its Build branch, before the `card.build` test:

```ts
if (!this.hasWorktree(card)) return this.addError(cardId, "build", "Build couldn't start: the card has no worktree.", ["retry"]);
```

No `finishBuild`, no `startDeveloper` and no `startTurn` runs, so no session starts and no git runs.

What ran before the check stays as it is: `stopCardServers`, and the `build: null`, `blockJudged: false` and
`smallBugsSent` update. A card with no worktree has no servers to stop. The small bugs are worked out again on each
start, so Retry gives the same set. The `finally` block clears `starting` and settles the card's state as on any
failed start. Build's own check stays although `startTurn` checks too: `mainBase` and `mergeMain` run before
`startTurn`, and Build's line names the lane.

`startTurn` (`hive.ts`) gets the same test, after `requireCard` and before `startTurnRow`, `turnRunning` and
`setState`:

```ts
this.refuseWithoutWorktree(card); // HttpError(409, "The card has no worktree. Park it to start it fresh.")
```

Nothing is marked as running, so there is nothing to undo. A restart's cut-off turn gets its role's line, such as "The
developer couldn't restart: The card has no worktree. Park it to start it fresh.", with Retry. A real card always has
its worktree before its first turn: Refine sets `worktreePath` before the product owner's turn starts.

`sendMessage` (`hive.ts`) runs the same refusal right after `refuseWhileWaiting`. It comes before your line or an
amendment's takeover note is written. Without it, a refused reply would leave a "you" line, and an amendment taken
over, with no session behind them. One private test, `hasWorktree(card)`, holds the worktree check for these places.

The runner guard in each of `git/index.ts`, `git/ship.ts` and `git/record.ts`:

```ts
async function git(cwd: string, args: string[]): Promise<GitResult> {
  if (!cwd) throw new GitError(NO_FOLDER);
  …
}
```

The parameter stays typed `string`. The `null` arrives at run time through a `worktreePath!`. `ship.ts` throws
`GitError` too: its callers already catch and show errors, such as `runLanding`'s `catch`.

`docs/architecture/card-moves.md` gets one Build row: Build's start or its Retry finds no worktree, or its folder gone,
and the card stays in Build with the line and Retry. Any other session start, a reply included, is refused with 409.
The row names its test, as every row does. The item "Build runs git in the hive's own folder for a card with no worktree" leaves
`docs/CLAUDE_TODO.md`. A changelog entry, `docs/changelog/2026-12-16-build-refuses-a-card-without-a-worktree.md`,
records the guards and `startTurn`'s check. Its Detail lists the four runners left without a guard, the committer's
session that calls the runner directly, and the 34 `worktreePath!` calls that still pass `null` to other code.

## Open questions

- **Q:** Should a worktree folder that is gone get its own line? **Default:** no. The same line fits both, and Park is
  the way out for both.

## Alternatives considered

- **Check at each `worktreePath!` call.** 35 sites, and the next new call can miss it. Rejected for the runner guards,
  which hold for every call.
- **Return `{ ok: false }` from `git()`.** Callers would read it as git's answer. `mergeMain` would return `failed`
  as for a real merge error, and `mergeInProgress` would say no merge is open. Rejected.
- **Guard only Build's Retry.** `retry()` would run the worktree test before it re-sends `lastMessage`. Rejected in the
  Spec chat as the only guard: turns in other lanes would still start in the hive's own folder. Build's Retry has the
  check anyway, from main's spec, next to `startTurn`'s.
- **"Park it to start it fresh." in Build's line, and a 409 for Build's re-sent message.** This spec asked for both.
  Main's spec landed first with the shorter line and the Retry check, and its tests check both. The person chose to
  keep it as built in Check.
- **Keep Build's check only, and narrow the Outcome.** Rejected in the Spec chat: a re-sent developer message would
  still start a session with full access in the hive's own folder.
- **Make `worktreePath` non-null on Build cards.** It would change the `Card` type that every lane shares, and seeded
  cards would still carry `null`. Rejected for this card.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Three runner guards, one check each in `startDeveloper` and `startTurn`, their tests,
  one card-moves row and the changelog. Each edit is small and settled by this spec, and no part is worth a hand-off.

## Amendments

- 2026-12-18: Design: `sendMessage` refuses a reply on a card with no worktree before it writes your line or a takeover note. The build added it, so a refused reply leaves no line that no session received.
- 2026-12-18: Outcome, How to verify, Key decisions and Design: Build's line is now "Build couldn't start: the card has no worktree.", without "Park it to start it fresh.". Main's spec for the same bug landed first with that line and its tests, and the person chose to keep it as built.
- 2026-12-18: Key decisions and Design: Build's Retry runs `hasWorktree` before its three paths, so every Retry writes the chat line, and only other session starts get the 409. The build kept main's Retry check, and the person chose to keep it as built.
