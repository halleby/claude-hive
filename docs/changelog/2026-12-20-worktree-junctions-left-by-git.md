# Landed cards leave no worktree folder on Windows

`git worktree remove --force` exits 0 and keeps a directory junction on Windows, with the folders above it, and forgets
the worktree. So Ship, Park, Drop and Delete left the card's folder in `.claude/worktrees/` with no note: 57 in
claude-hive alone. Every removal now unlinks links first, runs git, deletes what git left inside
`.claude/worktrees/`, prunes, and fails only when the folder is still there. A sweep at each hive start removes the
folders already left over. Spec: `docs/specs/2026-12-20-landed-cards-leave-no-worktree-folder-on.md`.

## Detail
- Reproduced with git 2.56.1.windows.1 on 2026-12-21: a worktree with a junction to a folder outside it. Git exits 0,
  `git worktree list` no longer names it, and the folder stays. In that run the junction itself went and the empty
  folder stayed; on 2026-12-20 the junction stayed too. The removal doesn't depend on which.
- The link walk unlinks each symbolic link and junction before git or `fs.rm` runs, so no recursive delete, git's or
  Node's, ever meets a link. Rejected `fs.rm` alone: Node 24 doesn't follow junctions, but the brief asked for no
  recursive delete to meet one. Rejected `cmd /c rmdir /s /q`: Windows only, and it fails on long paths.
- The fallback `fs.rm` runs only on a path inside `<root>/.claude/worktrees/`, checked as given and as a real path
  through the links above it. A worktree anywhere else gets git's removal only, and its folder may stay with "The
  folder is still there." The real-path check, and the sweep's refusal of a project whose `.claude` or
  `.claude/worktrees` is a link, came from a security review: a cloned repo can track `.claude` as a symlink out of
  the repo, and the sweep would then have deleted the folders it leads to.
- Done means the folder is gone: a git failure followed by a delete that worked is a success, so `removeCardWorktree`
  no longer throws for a folder that was already gone. It now runs `git branch -D` even when the folder stays, and
  throws "The worktree: … The branch: …" when both fail. The landing's note reads "worktree or branch" for that reason.
- The start sweep trusts git's list: a folder git lists, even a stale one, stays. It reads
  `git worktree list --porcelain -z`, since a path git quoted would match no folder and that folder would go. A
  project whose list fails is skipped whole.
- The sweep is awaited before `putBackAfterRestart()` and has no timer, unlike the branch sweep: on a timer it could
  meet a worktree `git worktree add` made that the card hasn't stored yet. It starts no new folder after 30 s
  (`WORKTREE_SWEEP_LIMIT_MS`), since `scripts/restart-hive.mjs` rolls an update back when `/api/health` doesn't answer
  in 90 s. The first start after the landing has about 58 folders to remove and may take two or more starts.
- Not verified here: the first real start on claude-hive's own leftover folders, and gotm-builder's shared
  `toolchains/` folder after it. The tests use a junction to a temp folder, made with `symlinkSync(…, "junction")`.
- No search for why git left the claushift and claustats folders, which hold real files and paths up to 381
  characters. The delete after git covers them.
