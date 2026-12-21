# Landed cards leave no worktree folder on Windows

On Windows, `git worktree remove --force` deletes a worktree's files but keeps each directory junction and the folders
above it. It still exits 0 and forgets the worktree, so Ship, Park, Drop and Delete leave the card's folder in
`.claude/worktrees/` and write no note. Reproduced on 2026-12-20 with git 2.56.1: the junction stays, `git worktree
list` no longer names the folder, and `git branch -D` works. claude-hive holds 57 such folders, and claushift and
claustats one each with real files and paths up to 381 characters. This card gives both git functions one removal:
links first, then git, then a delete of what git left, and a check that the folder is gone. A sweep at each hive start
clears the folders already left over.

## Outcome

**What you get:**

- A landed, parked, dropped or deleted card leaves no folder in `.claude/worktrees/`, with or without junctions, and
  with paths over 260 characters.
- The target of a junction keeps every file.
- A folder that still can't be removed shows the caller's existing note, as a git failure does today.
- At each start the hive removes the leftover folders in each project's `.claude/worktrees/`, and logs each one.

**How to verify:**

- In a throwaway repo, add a worktree with a junction to a folder outside it, then run the removal: the worktree's
  folder is gone and the outside folder keeps its files.
- Do the same with an untracked file at a path over 260 characters: the folder is gone.
- Put three folders in `.claude/worktrees/`: one git doesn't list, one git lists, one a card points to. Start the hive:
  only the first is gone, and the hive's log names it.
- After the landing, start the hive, and again while the log says the sweep stopped at its limit: claude-hive's
  `.claude/worktrees/` holds only folders git lists or a card points to, and gotm-builder's shared `toolchains/`
  folder keeps its files.

## The result

- **What:** The app: worktree removal in `packages/backend/src/git/` that leaves no folder behind, and a sweep of
  leftover folders at each hive start.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **One removal for every caller** (extends). A new `removeWorktreeFolder(root, worktree)` in
  `git/worktreeRemoval.ts` does the whole removal. `removeWorktree` (`git/index.ts`) becomes a call to it, and
  `removeCardWorktree` (`git/ship.ts`) calls it before its branch delete. The four callers in `hive.ts` keep their
  logic, so their notes and Park's retry loop stay as they are.
- **Links first, never followed** (new). Before git runs, the removal walks the worktree and unlinks each symbolic link
  and junction, without going into it. The hive then doesn't depend on how git, or any recursive delete, treats a
  junction.
- **Delete what git leaves** (new). When the folder is still there after git, the removal deletes it with
  `fs.rm(path, { recursive: true, force: true })`, then runs `git worktree prune`. Checked on Node 24.22.3 on this
  machine: `fs.rm` removes a junction without following it, and a 485-character path.
- **The fallback delete stays inside `.claude/worktrees/`** (new). The removal runs `fs.rm` only on a path inside
  `<root>/.claude/worktrees/`. Any other path gets git's removal only, as today.
- **Done means the folder is gone** (diverges). Today git's exit code decides. Now the removal checks the folder last
  and throws only when it is still there. A git failure followed by a successful delete is a success: the prune clears
  git's record.
- **The branch goes even when the folder stays** (extends). `removeCardWorktree` runs `git branch -D` after a failed
  removal too, then throws the removal's error. When git still lists the worktree, the branch delete fails as well,
  and the error gives both reasons.
- **A sweep once per start** (new). `Hive.sweepWorktreeFolders()` runs once, awaited in `server.ts` before
  `putBackAfterRestart()`. So it runs before any turn, setup or HTTP request. After 30 s it starts no new folder, so
  a start stays inside Restart and update's 90 s health wait; the next start removes the rest. It has no timer, unlike
  `startBranchSweep()`: on a timer it could meet a worktree that `git worktree add` made but the card hasn't stored yet.
- **The sweep trusts git's list** (new). It removes a folder only when `git worktree list` doesn't name it and no
  card's `worktreePath` does. A project where `git worktree list` fails is skipped whole.

## Non-goals

- No change to how setup or npm make junctions.
- Nothing outside `<repo>/.claude/worktrees/`, and no folder git lists, even a stale one.
- No page, button, setting or card note for the sweep. It writes to the hive's log only.
- No search for why git left the claushift and claustats folders. The delete after git covers them.

## Design

### The removal (`git/worktreeRemoval.ts`)

`removeWorktreeFolder(root, worktree)` runs these steps in order:

1. **Links.** When the folder exists, walk it with `readdir(dir, { withFileTypes: true })`. `unlink` each entry whose
   `isSymbolicLink()` is true, and go into each directory that isn't a link. On Node 24, a junction's `Dirent`
   reports `isSymbolicLink()` true and `isDirectory()` false, and `unlink` removes the junction only. A failed unlink
   throws.
2. **Git.** Run `git worktree remove --force <worktree>` in `root`. Keep the result; don't throw yet.
3. **What git left.** When the folder still exists and lies inside `<root>/.claude/worktrees/`, run `fs.rm` on it.
   Keep its error; don't throw yet.
4. **Prune.** When step 2 failed or step 3 ran, run `git worktree prune`, so git forgets a folder that is now gone.
5. **Check.** When the folder still exists, throw a `GitError` with git's reason when step 2 failed, else the delete's
   reason, else "The folder is still there."

The inside test resolves both paths and compares them as `restart/controller.ts`'s `samePath` does: lowercased on
Windows. The walk costs one `readdir` per folder, beside git's own delete of the same files.

`removeCardWorktree(root, worktree, branch)` calls the removal in a `try`, then always runs `git branch -D <branch>`.
When both fail, it throws one error with both reasons. When one fails, it throws that one's error.

### The sweep

A new git function, `leftoverWorktreeFolders(root, keep: string[]): Promise<string[]>`, on `GitService` too:

- It reads `<root>/.claude/worktrees/`, and returns `[]` when the folder is missing.
- It takes only entries that are directories and not links. Files and links stay.
- It reads `git worktree list --porcelain` in `root`. When git fails, it throws, and the sweep skips the project.
- It keeps a folder when a listed path or a `keep` path is the folder or lies inside it, such as a listed
  `.claude/worktrees/a/b` for the folder `a`. It returns every other folder. Paths are compared as real paths
  (`realpath` where they exist), lowercased on Windows. Git prints `C:/…` with forward slashes, and `realpath` makes
  both sides alike.

`Hive.sweepWorktreeFolders()` gathers `keep` from every card's `worktreePath`, in every project and lane. For each
project it calls `leftoverWorktreeFolders`, then `removeWorktree` on each folder, one at a time. It logs "Removed the
leftover folder <path>." or "Couldn't remove the leftover folder <path>: <reason>", and "The worktree sweep skipped
<project>: <reason>" for a skipped project. A failure never stops the start.

The sweep has a time limit, `WORKTREE_SWEEP_LIMIT_MS = 30_000`. Before each folder it checks the time spent. Past the
limit it starts no new folder and logs "The worktree sweep stopped at its 30 s limit. The next start removes the
rest." A folder whose removal has begun finishes. `scripts/restart-hive.mjs` rolls an update back when `/api/health`
doesn't answer in 90 s (`healthMs`), and the first start after the landing has about 58 folders and 23,000 files to
remove.

### Docs

- `docs/architecture/git.md`: the Ship, Park and Delete rows name the removal's steps, and a new row "Hive starts"
  describes the sweep.
- `docs/architecture/restarts-and-long-waits.md`: one line on the sweep's place before `putBackAfterRestart`.
- `docs/CONCEPT.md`, Worktrees: one bullet saying the hive removes leftover folders at each start.
- A changelog entry, `docs/changelog/2026-12-20-worktree-junctions-left-by-git.md`, that names the git behaviour:
  "`git worktree remove --force` exits 0 and keeps a directory junction on Windows".

## Open questions

- **Q:** At a landing that removes the branch but not the folder, the note says "The card's worktree and branch
  couldn't be removed". Change it? **Default:** change "and" to "or" in `finishLanding`'s note. The error after it
  names what stayed.
- **Q:** Should the sweep also log the folders it keeps? **Default:** no. Only removals, failures and skipped projects
  go to the log.

## Alternatives considered

- **`fs.rm` alone, with no link walk.** Shorter, and Node 24 doesn't follow junctions. Rejected: the brief asks that no
  recursive delete, git's or Node's, ever meets a link.
- **`cmd /c rmdir /s /q`.** It doesn't follow junctions either, but it works only on Windows and fails on long paths.
- **The sweep on the branch sweep's 6-hour timer.** Rejected for the race with a card's `git worktree add` above.
- **An awaited sweep with no time limit.** Rejected: the first Restart and update could pass the 90 s health wait and
  roll back.
- **Only the list awaited, the removals after `app.listen` in the background.** Rejected: you chose the awaited sweep
  with a 30 s limit, so it still ends before any turn or setup.
- **Clearing the 57 folders by hand once.** Rejected in Refine: the sweep also catches leftovers from any later cause.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** Five backend files (`git/worktreeRemoval.ts`, `git/index.ts`, `git/ship.ts`,
  `hive.ts`, `server.ts`) and their tests, on one code path. The delete must never follow a link, so the work needs
  care, not parallel agents.
