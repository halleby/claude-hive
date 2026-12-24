# A landing's tests run with the worktree on its branch

Ship runs the tests in the card's worktree while it stays on the card's branch: main is merged into the branch first, and
the tests run only when the result is byte for byte what would land. Until now the worktree was switched to the squash
commit, off its branch, and work saved there after a failed landing could be lost.

## Detail

- A second worktree only for the tests was rejected. It would have no installed dependencies and none of the card's local
  files, so each landing would start with a full setup.
- The merge commit stays on the card's branch and never reaches main, which still gets the one squash commit.
- What the tests change in the worktree's tracked files is discarded when they end, as it was with the squash commit.
- `putOnBranch` stays for a worktree an older hive left on a squash commit.
