# Hive sessions have the Artifact tools

Every session the hive starts now has `Artifact`, `ArtifactData` and `ArtifactComments`, as your own Claude Code
sessions do, so a card whose work reads a claude.ai artifact no longer stops partway. Your own `CLAUDE_CODE_ARTIFACT`
wins: a hive started with `0` gives no session the tools. Every role file now says what to do when a tool its work
needs is missing: name it, never work around it, and stop as blocked or ask.

## Detail
- Cause: the Claude Code the Agent SDK bundles (2.1.332) turns the Artifact tools off for SDK entrypoints
  (`sdk_default_off`) unless `CLAUDE_CODE_ARTIFACT` or `CLAUDE_CODE_BRIDGE_CHILD_ARTIFACT` is on, and the SDK sets
  `CLAUDE_CODE_ENTRYPOINT=sdk-ts` for every session. The account's feature flag and admin policy still apply after
  that gate.
- The variable sits in the same `env` block of `sessions/sdkRunner.ts` as `PLAYWRIGHT_MCP_HEADLESS`
  (`2026-12-01-headless-playwright-in-hive-sessions`). Unlike that one it isn't forced: the hive's own value is passed
  on when it's set and not empty, else `1`. An empty value would read as off, so it counts as unset.
- Rejected `CLAUDE_CODE_BRIDGE_CHILD_ARTIFACT`: it's named for a bridge child process, and it can't turn the tools off.
- Rejected naming the tools in `tools` or `allowedTools`: that isn't the gate's switch, and `tools` replaces the
  default tool set.
- Rejected a `ROLE_TURNS` flag like `taskTools`: every session gets the tools, as your own sessions do.
- Rejected always forcing `1`, as `PLAYWRIGHT_MCP_HEADLESS` is: it would override `CLAUDE_CODE_ARTIFACT=0`.
- Rejected one shared missing-tool block that the runner appends to every session: the way out differs by role (a
  `blocked` report, a question, or a talk turn that ends `waiting`), and the Role prompts page wouldn't show it.
- When only part of a turn's work needs the missing tool, the role does the rest and names what it left undone, so
  the reviewer's, setup's and committer's "only if" rules on `blocked` stay as they were.
- The designer's "No session can open claude.ai" narrowed to "No session can open Claude Design": sessions can read
  a claude.ai artifact now, and the old sentence would send a designer given an artifact link to ask for exports.
- The environment reaches every new turn once the hive restarts, resumed sessions included, since each turn is its own
  process. The role lines reach only sessions started after the change: instructions are recorded at a session's
  first turn.
- `Explore` and `Plan` subagents still lack the Artifact tools; `general-purpose` has them. The hive doesn't change
  that. The trust probe and the `/usage` read don't use the runner, and don't get the variable.
- Checked before the build, with a bare `query()` on the same login: no Artifact tool without the variable, all three
  with `CLAUDE_CODE_ARTIFACT=1`, and a session with it read the review page's artifact and its data. At build time: the
  runner's environment tests, the role-file tests (through `listRoles()`, which the Role prompts page reads) and
  typecheck. Not checked: a session started through the hive's own runner. That check is left for Try it.
