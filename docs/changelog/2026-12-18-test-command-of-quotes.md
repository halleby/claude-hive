# A test command of only quotes runs no tests

Ship now reads a saved test command of only straight quotes and white space, such as `""`, as no test command. The
card lands with "No tests ran: the setup found no test command." Before, `sh` ran `""`, exited 127, and Ship sent the
card to Build, where the developer couldn't fix it. A new setup that reports such a command saves it as `""`.
Spec: `docs/specs/2026-12-18-a-test-command-of-quotes-means-no-tests.md`.

## Detail
- One check, `isEmptyCommand` in `spec/reports.ts` (`/^["'\s]*$/`), serves both `parseSetupReport` and
  `landingTests`. The parse alone would leave a setup already saved with `""` failing at the landing.
- Words such as `none`, `n/a` or `-` still count as commands, and so do typographic quotes (`“”`, `‘’`) and backticks.
- A setup already saved with `""` keeps its `Tests: ""` line in the developer's and reviewer's messages and in Try it's
  Worktree fold. **Prepare it again** replaces it. Only the landing reads the saved value through the check.
- A test command of white space only is now saved as `""`. Before, the parse kept it as the setup wrote it.
