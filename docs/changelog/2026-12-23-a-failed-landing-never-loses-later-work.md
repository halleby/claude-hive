# A failed landing never loses later work

A fix made after a landing that failed or was cut off now always lands. Before, the worktree could stay on the squash,
apart from the card's branch: the fix went there, the next landing squashed the branch without it, and the card went
to Done. The hive now puts the worktree back on the branch before anything works in it, and refuses where it can't.

## Detail
- **One helper, `putOnBranch` in `git/ship.ts`.** Landing, Back to Try it, the start's recovery and the developer's
  start use it. It drops what the tests changed in the worktree, then switches. When the worktree holds commits the
  branch lacks, it refuses and names the folder: which side is right is for a person to say.
- **A stored landing is settled before Back to Try it** (`settleLanding`). With an origin that can't be reached, the hive
  can't tell whether the push got through, so the press is refused until it can.
- **No remote:** when local main moves during the tests, the landing squashes again, up to three times, as it does with
  a remote. It stopped before, with advice that didn't fit.
- **Check compares with the main the hive uses,** `origin/main` when there is one. The reviewer and Build's file list
  read local main, which can be behind, so they listed files other cards had landed.
- A landing that throws after its push now writes an error with Retry. Run the step waits while a step runs or is read
  back. A finished owed step also stops what still listens on the card's ports.
- **Setting the worktree up again keeps the list of copied files.** A second setup emptied it, and a checkpoint could
  then commit a copied `.env` that the repo doesn't ignore. See `2026-12-23-security-review-fixes`.
- **Known gap:** when a card lands with a step still owed and its branch can't be deleted, a note names the branch and
  it stays until you delete it by hand.
