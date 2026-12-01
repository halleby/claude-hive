# Hive sessions run Playwright MCP headless

Every hive session now gets `PLAYWRIGHT_MCP_HEADLESS=true` in its environment, so the Playwright MCP server from your
user settings no longer opens a visible Chrome window when a hive session uses it. Your own Claude Code sessions don't
get the variable and stay headed. `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` is still added only for roles with `taskTools`
(the developer).

## Detail
- `env` in `sessions/sdkRunner.ts` is now set on every `query()`, not only for `taskTools`. It replaces the whole
  environment, so `process.env` is spread into it as before.
- Rejected adding `--headless` to the `playwright` entry in `~/.claude.json`: that would make your interactive sessions
  headless too.
- Untested: whether Claude Code passes its own environment on to stdio MCP servers. If a hive session still opens a
  window, the fallback is to override the `playwright` server in the runner's `mcpServers` with the same command plus
  `--headless`. That override would have to repeat the command from your settings, and is merged with the `hive`
  server the runner already passes.
- Verified only by the backend tests and typecheck. No live session with Playwright MCP was run, and no test asserts
  the variable, since the tests use the fake runner from `testing.ts`, not `sdkRunner.ts`.
