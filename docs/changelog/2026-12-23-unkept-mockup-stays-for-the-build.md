# An unkept mockup stays in the worktree for the build

A mockup you don't keep is no longer deleted at sign-off. It stays in the card's worktree until the card lands or is
parked, ignored by git, so it never reaches main. The spec can have the build made from a file there, such as a
generated image or the code that draws it. Before, sign-off deleted such a file just before Build needed it. Ported
from Martin's `8569d28`.

## Detail
- **Revisits `2026-11-28-mockup-lane-and-designer-role`,** which deleted the folder so Build's checkpoint
  (`git add -A`) couldn't commit it. Sign-off now writes a `.gitignore` of `*` into the folder, after the lines of one
  the designer made. A failed write refuses sign-off. Discard them and land leaves ignored files alone.
- **Sign-off unstages the folder first:** a Keep that a commit hook refused leaves it staged, and `.gitignore` doesn't
  touch staged files.
- **Keep it after all** takes the hive's lines out of that `.gitignore` before it commits, so it works after Back to
  Spec too.
- **The spec writer** is told the files stay, and that the spec names one only as a build source. The planner, developer
  and reviewer are told where the folder is, while it has files.
- Known gap: the spec on main can name a file that isn't there once the card has landed.
- Known gap: Ship runs its tests in the card's worktree, where the ignored folder still is, so code that wrongly reads
  from it passes there and breaks on a fresh checkout of main.
- Known gap: parking the card after sign-off removes the pages with the worktree.
- Edited tests, which pinned the delete: five in `mockup.test.ts`, two in `KeepMockupLine.test.tsx` and one in
  `MockupPanel.test.tsx`.
