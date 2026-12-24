# A conflict in docs only skips Check

When a landing stops on a conflict in docs, and the developer's fix changes nothing but docs, the card goes straight back
to Ship. A second Check round read the same code again and took about an hour.

## Detail

- What main brought in doesn't count, as it doesn't when main moves and the landing meets no conflict. Ship runs the tests
  on the squash either way.
- `changedByHand` reads what the developer changed: `git log --first-parent --remerge-diff` shows a merge only where it
  differs from git's own. It needs git 2.35. When git fails, or the branch was rewritten, the card goes to Check. So it
  does when a merge brought in commits that aren't on main, since that merge's own diff doesn't show them, or when the
  worktree has something else checked out than the card's branch.
- A doc is a Markdown or text file in a `docs/` folder, or a Markdown file at the repo's top (`isDocFile`). A `CLAUDE.md`,
  a doc it imports, the rulebook and Markdown elsewhere, such as `roles/`, are not.
- Any open spec issue, a small bug sent along, or a step that runs in Build still takes the card through Check.
