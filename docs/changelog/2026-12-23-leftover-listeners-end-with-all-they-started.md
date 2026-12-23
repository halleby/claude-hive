# Leftover listeners end with all they started

When a card leaves Build, Check or Try it, a leftover server on its ports is ended on Windows by the tree ender Stop uses.
`taskkill /T` missed what a server started while it was being ended, and that process kept the worktree's folder.

## Detail

- It costs a second PowerShell start for a sweep that finds a listener, and nothing for one that finds none.
- The real-listener test in `ports.test.ts` has 60 s where it had 20 s, for that second start: it took 7 s beside three
  suites and more than 20 s beside four. What it asserts is unchanged.
