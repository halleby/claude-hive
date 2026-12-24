# A landing names the instructions it changes

Ship, and the question before a landing on Home, now name each file the card changes that later sessions obey: any
`CLAUDE.md` and the docs it imports, `AGENTS.md`, `.claude/`, `.mcp.json`, the role prompts in `roles/` and the rulebook.
A card could change those before and you'd see only a file count.

## Detail

- `isInstructionFile` holds the list by path, and `instructionTest` adds what each of those files imports with `@path`, up
  to six deep, and what a symbolic link in their place points at, links inside a linked folder too, on main and on the
  branch. Where a path ends isn't certain, as in `@docs/a.md#rules` or `**@docs/a.md**`, so each place it could end is
  tried against the commit's files. When a repo's imports are too long or too many to try, every file the card changes
  counts. A card can't take a doc out of `CLAUDE.md` and change it unseen.
- It is a warning and stops no press. Only a project that lands by itself waits for you. In this repo that is most cards,
  since `CLAUDE.md` imports `docs/CONCEPT.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN-PRINCIPLES.md`.
- The files are read from the card's branch, not from the worktree's `HEAD`: the branch is what lands. A landing nobody
  pressed reads them once more just before its squash is tested.
- An `@path` in code counts too, though Claude Code doesn't follow it. Telling code from prose needs a Markdown reader that
  always agrees with Claude Code's, and one file too many only asks for a press.
- The card keeps whether you pressed (`cards.land_pressed`), so a restart or a wait for the limit can't turn a landing
  nobody pressed into one you did.
- An import with an absolute path or from `~` isn't followed, even when it points into the repo.
- A doc a session is only told to read, such as one named in `CLAUDE.md` without `@`, isn't named.
