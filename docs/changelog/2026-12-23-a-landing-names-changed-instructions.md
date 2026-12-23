# A landing names the instructions it changes

Ship, and the question before a landing on Home, now name each file the card changes that later sessions obey: any
`CLAUDE.md` and the docs it imports, `AGENTS.md`, `.claude/`, `.mcp.json`, the role prompts in `roles/` and the rulebook.
A card could change those before and you'd see only a file count.

## Detail

- `isInstructionFile` holds the list by path, and `instructionTest` adds what each `CLAUDE.md` imports with `@path`, up to
  six deep, on main and on the branch. A card can't take a doc out of `CLAUDE.md` and change it unseen.
- It is a warning and stops no press. Only a project that lands by itself waits for you. In this repo that is most cards,
  since `CLAUDE.md` imports `docs/CONCEPT.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN-PRINCIPLES.md`.
- The files are read from the card's branch, not from the worktree's `HEAD`: the branch is what lands. A landing nobody
  pressed reads them once more just before its squash is tested.
- A doc a session is only told to read, such as one named in `CLAUDE.md` without `@`, isn't named.
