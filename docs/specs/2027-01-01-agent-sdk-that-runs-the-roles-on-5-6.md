# Agent SDK 0.3.358, so the roles run on 5.6

The backend pins `@anthropic-ai/claude-agent-sdk` at 0.3.332. Its bundled Claude Code (2.1.332) resolves the `opus`
and `sonnet` aliases to `claude-opus-5-5` and `claude-sonnet-5-5`, so no role runs on 5.6. This card moves the pin to
0.3.358. Its bundled Claude Code (2.1.358) resolves them to `claude-opus-5-6` and `claude-sonnet-5-6`, the default
since 2.1.354. The role files keep their aliases and efforts. The build adapts the SDK callers to four changes between
the two versions, and a probe in Build reads the model and effort of one session per alias from its transcript.

## Outcome

**What you get:**

- Every role with `model: opus` runs on `claude-opus-5-6`, and every role with `model: sonnet` on `claude-sonnet-5-6`,
  each at the `effort:` of its role file. Fable and Haiku roles stay on `claude-fable-5-2` and `claude-haiku-5-5`.
- The developer's subagents run at an effort from the card's size: `high` on a medium card, `xhigh` on a large or
  complex one. Without it they would drop to `medium`, the default of Opus 5.6 and Sonnet 5.6.
- A turn resumed after you switch account carries on, as the limit hold expects.
- A reply that a broken stream cut off leaves no partial text in the stored chat. The text it streamed live clears
  when the retried reply's block lands.
- The changelog entry records the probe, and the effort-sweep follow-up says the sweep can start on 5.6.

**How to verify:**

- `packages/backend/package.json` pins `@anthropic-ai/claude-agent-sdk` at exactly `0.3.358`, and `package-lock.json`
  resolves it and its eight platform packages at 0.3.358. Checked by: the tester.
- `npm test` and `npm run typecheck` pass on Windows. Checked by: a test.
- Every `query()` that `SdkRunner` starts gets `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1` in its environment, also when the
  hive's own environment sets it to `0`. Checked by: a test, in `packages/backend/src/sessions/sdkRunner.test.ts`.
- An assistant message with `aborted: true` and no Stop asked gives no text block, no activity line and no checklist
  change, and its tokens still count. After a Stop, the same message still gives its text. Checked by: a test, in
  `packages/backend/src/sessions/sdkRunner.test.ts`.
- Open the four probe transcripts that the changelog entry names. The `assistant` lines give the model. The
  `api-request-blob` lines' `output_config.effort` gives the effort. `opus` shows `claude-opus-5-6` at `high`, and
  `sonnet` shows `claude-sonnet-5-6` at `low`. `fable` shows `claude-fable-5-2` at `medium`. `haiku` shows
  `claude-haiku-5-5` at `medium`, or no effort when the changelog entry says the model takes none. Checked by: the
  tester.
- The `sonnet` probe's transcript has a `browser_navigate` call whose result is not an error. Checked by: the tester.
- The `opus` probe's subagent transcript, which the changelog entry names, shows `claude-sonnet-5-6` at `high`.
  Checked by: the tester.
- `roles/developer.md` tells the developer to pass `effort` on each Agent call, from a table: `high` on a medium card,
  `xhigh` on a large or complex one. Its front matter is unchanged. Checked by: the tester.
- Open the card's app. Home loads, and the Board lists the cards. Checked by: the tester.

## The result

- **What:** The app: the backend on Agent SDK 0.3.358, with the roles on Opus 5.6 and Sonnet 5.6.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Differences from the brief

- **Out of scope**
  - Brief: A change to any role file's `model:` or `effort:`.
  - Spec: Every role file's front matter stays, but `roles/developer.md` gains a table of subagent efforts by card
    size.
  - Settled: You chose effort by the card's size in the Spec chat, answering the question about the developer's
    subagents.

## Key decisions

- **Exact pin** (reuses). `"@anthropic-ai/claude-agent-sdk": "0.3.358"`, with no caret, as the pin is today. The
  lockfile moves with it. The bundled Claude Code decides which model each alias gives, so a silent minor update would
  change which models the roles run on.
- **The role files keep their front matter** (reuses). They keep the aliases `opus`, `sonnet`, `fable` and `haiku`,
  and their `effort:` lines. The bump alone moves the aliases to 5.6. The brief puts those lines out of scope.
- **Subagent effort by card size** (new). `roles/developer.md` gains a table the developer reads before it starts a
  subagent: `high` on a medium card, `xhigh` on a large or complex one. It passes that level as the Agent tool's
  `effort`. Minor and small cards get no subagents, so the table leaves them out. Chosen in the Spec chat. Without it,
  a subagent runs at its model's default, which 2.1.354 made `medium` on Opus 5.6 and Sonnet 5.6.
- **Turns carry on after an account switch** (extends). `SdkRunner`'s `env` adds `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG:
  "1"`, forced over the hive's own value, as `PLAYWRIGHT_MCP_HEADLESS` is. Since Claude Code 2.1.341, a print-mode
  session stops before it continues another account's session (rolling out). The limit hold resumes the same session
  after you switch account (`docs/CONCEPT.md`, The plan's usage limit), so that resume would stop. A Build probe can't
  switch accounts, so a test checks the value.
- **A broken stream's partial message is skipped** (extends). In 0.3.358, `aborted: true` on an assistant message also
  means a broken stream cut it off, and Claude Code then retries the request. In 0.3.332 it meant an interrupt only.
  `SdkRunner` skips such a message's blocks for the chat, the activity line and the checklist, unless a Stop was asked.
  The token counter still reads it. Without the skip, the chat shows the partial text and then the retried reply, and a
  cut-off tool call holds the activity line open. The text already streamed through `onTextDelta` stays in the live
  bubble until the retried reply's block lands, as the card page and the project chat clear it only on a new message
  (`cardState.ts`, `projectChatState.ts`). Broken streams are rare, so the frontend doesn't change.
- **Inline settings go over stdin** (extends). `usage/usageProcess.ts` and `sessions/commands.ts` pass inline
  `settings` (`disableAllHooks`), and now also `settingsDelivery: "initialize"`. Since 0.3.345, leaving it unset is
  deprecated, and it warns once per process where `spawnClaudeCodeProcess` is set, as in the usage process.
  `'initialize'` is the default the SDK announces, and the bundled Claude Code reads it.
- **MCP servers go over stdin, by the SDK's new default** (reuses). 0.3.333 changed `mcpServersDelivery`'s default from
  `'argv'` to `'initialize'`. The tester's stdio browser server now reaches Claude Code in the initialize request, not
  in `--mcp-config`. The hive sets nothing. The `sonnet` probe checks that the browser server still answers.
- **Hand-read fields stay hand-read** (reuses). 0.3.358 still doesn't declare `narration_block_indexes`,
  `prompt_submit_outcome`, `apiErrorParams`, or the transcript fields `TranscriptMessage` adds. The readers stay as
  they are. The four comments that name 0.3.332 as the version checked now name 0.3.358.
- **No new SDK fields are read** (reuses). 0.3.358 adds optional fields the hive doesn't need now:
  `utilization_precise` on the usage request's buckets, `usage_limit` on `api_retry` messages, and `task_type` on task
  notifications. It also adds a `./testing` export. The hive reads none of them.
- **The probe is a throwaway script** (reuses). It runs `SdkRunner` itself in the worktree, as the live checks in
  `2026-11-26-sdk-fork-report-trust-checks` and `2026-12-06-background-tasks-off-in-hands-off-turns` did. It isn't
  committed: its findings go in the changelog entry.

## Goals

- Run every Opus and Sonnet role on its 5.6 model, at its role file's effort.
- Keep every SDK caller working on 0.3.358 as it did on 0.3.332, with no deprecation warning.
- Give the developer's subagents an effort chosen for the card, not the model's default.
- Give the effort sweep a start: a recorded check that the roles now run on 5.6.

## Non-goals

- A change to any role file's `model:` or `effort:` front matter.
- The effort sweep itself. It stays in `docs/follow-ups/effort-per-role-on-current-models.md`.
- A throwaway card on the real hive after the landing. The probe in Build stands in for it.
- New SDK features, such as `utilization_precise` for a finer usage meter.
- Prices for `claude-fable-5-1` and `claude-opus-5` in `shared/prices.ts` (see the token counter below).

## Design

### The bump

`packages/backend/package.json` pins `0.3.358`. The lockfile's entry for the SDK and its eight
`claude-agent-sdk-<platform>` packages move to 0.3.358. 0.3.358 keeps 0.3.332's peer dependencies
(`@anthropic-ai/sdk >=0.93.0`, `@modelcontextprotocol/sdk ^1.29.0`, `zod ^4.0.0`), which the repo already meets
(1.14.0, 1.32.2 and 4.6.7). On Windows the install runs with `--ignore-scripts`, then
`node node_modules/esbuild/install.js`, as `CLAUDE.md` says.

Claude Code 2.1.354 made `claude-opus-5-6` and `claude-sonnet-5-6` the default Opus and Sonnet "on most plans and
providers". On Enterprise they stay off until an admin turns them on. 0.3.358's bundles list both among their known
models, and 0.3.332's list neither. The probe is the check that this account gets them.

### What changed between 0.3.332 and 0.3.358, per caller

Read on 2027-01-01 from the two packages' `sdk.d.ts` (11,047 and 12,257 lines) and from the release notes of SDK
0.3.333 to 0.3.358 and Claude Code 2.1.333 to 2.1.358. "No change" means every option, method and field the file uses
has the same type in both, and no note names it. The backend's `tsc --noEmit` passes with no error against 0.3.358's
`sdk.d.ts`, run from a copy outside the worktree.

`sessions/sdkRunner.ts` uses `query()` with `model`, `effort`, `systemPrompt`, `permissionMode: "auto"`,
`settingSources`, `includePartialMessages`, `forwardSubagentText`, `mcpServers`, `allowedTools`, `strictMcpConfig`,
`additionalDirectories`, `hooks`, `tools`, `outputFormat`, `persistSession`, `env`, `canUseTool`, `resume`,
`sessionId` and `abortController`, then `interrupt()`, `tool()` and `createSdkMcpServer()`. It reads assistant
messages, `rate_limit_event`, `result`, `local_command_output` and `informational`. What changed for it:

- **Another account's session stops on resume** (Claude Code 2.1.341). The build adds the env variable above.
- **`aborted: true` also marks a broken stream** (0.3.339). The build adds the skip above.
- **`mcpServersDelivery` defaults to `'initialize'`** (0.3.333). Every request on the query then waits for Claude
  Code's first answer, `interrupt()` included, so a Stop pressed while Claude Code starts goes once it has answered.
  `stop()` already logs a rejection. No code change.
- **An action auto mode couldn't check ends the run with `is_error`** (0.3.337). On the subscription login the check
  runs, so the hive sees no change. See Open questions.
- **Read-only Bash with shell syntax goes to `canUseTool`** (0.3.347), under `default` and `acceptEdits`. The hive runs
  `auto`, so no change.
- **Effort on 5.6 starts at `medium`, and a saved `effortLevel` doesn't carry over** (Claude Code 2.1.354). Every role
  file sets `effort:`, so the roles don't change. The developer's subagents take no effort from the role file, so they
  would drop from your `xhigh` to `medium`. The build adds the subagent table below. `EffortLevel` is the same five
  levels.
- Its comment on `narration_block_indexes` names 0.3.358.

| Caller | Change in 0.3.358 | What the build does |
| --- | --- | --- |
| `usage/usageProcess.ts` | New `settingsDelivery`, as above. A custom `spawnClaudeCodeProcess` must end every line with a newline (0.3.347); the hive's spawn starts the real Claude Code, whose lines do. The usage request's buckets add an optional `utilization_precise`. | Sets `settingsDelivery: "initialize"`. Its comment names 0.3.358. |
| `usage/sdkUsage.ts`, `usage/classify.ts` | `accountInfo().subscriptionType` says "Claude subscription", not "Claude API", for a subscription whose plan is unknown (0.3.352). | Nothing. |
| `sessions/commands.ts` | New `settingsDelivery`, with no warning here. A `query()` whose `abortController` has already aborted starts no process and fails with `AbortError` (0.3.349); the reader already ends on that rejection. | Sets `settingsDelivery: "initialize"`. |
| `sessions/tokenCounter.ts` | A flagged message can switch Fable 5.2 to Fable 5.1, and Opus 5.5 to Opus 5 (Claude Code 2.1.345). The counter records the model as it comes, and `shared/prices.ts` has no price for either. | Nothing. The changelog entry names the gap. |
| `sessions/sdkTranscripts.ts`, `sessions/types.ts` | Two fixes: `getSessionMessages` no longer leaves out the turns after an unanswered question (0.3.347), and `getSubagentMessages` no longer drops parallel tool calls (0.3.333). The undeclared transcript fields are still undeclared. | Their 0.3.332 comments name 0.3.358. |
| `sessions/trustProbe.ts` | No change. | Nothing. |
| `sessions/apiError.ts`, `sessions/userContent.ts` | No change. `USAGE_LIMIT_ERROR_PREFIXES` is the same list. | Nothing. |

The env variables the hive sets (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`, `BASH_MAX_TIMEOUT_MS`, `CLAUDE_CODE_ARTIFACT`,
`CLAUDE_CODE_ENABLE_TODO_TOOLS`) are all still in the bundled SDK's list of known variables. A command whose timeout is
over 10 minutes no longer stops early in an SDK session (Claude Code 2.1.346), which the hands-off 30-minute timeout
needed.

### Subagent effort

The Chunks bullet of `roles/developer.md` gets one sentence and a table. The sentence tells the developer to pass
`effort` on every Agent call it makes, from the card's size, which its message already carries:

| Card size | Subagent effort |
| --- | --- |
| medium | `high` |
| large | `xhigh` |
| complex | `xhigh` |

The size comes from the message's line "The card is medium, by …" (`sizeLine` in `hive.ts`). A card with no size gets
no such line, and counts as medium. The Agent tool takes `effort` (`low` to `max`) in Claude Code 2.1.332 already. The
table holds for a subagent on any model. The front matter, `model: opus` and `effort: xhigh`, stays. Since the card changes a role prompt, Ship's panel
names `roles/developer.md`, and Land by itself waits for you.

### The probe

A script outside the repo runs four turns through `SdkRunner.start()`, in the worktree, one per alias. Each turn's role
has the alias, an effort and the instructions "Reply only ok.", and `persist` stays on so the transcript is written.
Each effort differs from the one the model starts at without it: `medium` on Opus 5.6 and Sonnet 5.6, and your
`effortLevel` (`xhigh`) on the others. So a transcript that shows it proves the hive's value reached the request.

| Alias | Effort | Expected model |
| --- | --- | --- |
| `opus` | `high` | `claude-opus-5-6` |
| `sonnet` | `low` | `claude-sonnet-5-6` |
| `fable` | `medium` | `claude-fable-5-2` |
| `haiku` | `medium` | `claude-haiku-5-5` |

The `sonnet` turn also gets the tester's browser, `browserServer(<temp folder>)` under `strictMcp`. Its message asks
it to call `browser_navigate` on `about:blank`, then reply ok. That checks the stdio server over the new
`mcpServersDelivery`. The `opus` turn starts one subagent through the Agent tool, on `sonnet` at effort `high`, that
replies ok. Its transcript, under the session's `subagents/` folder, checks that the Agent tool's `effort` reaches the
request. The `fable` and `haiku` turns set `noTools`.

The developer reads each transcript in `~/.claude/projects/<the worktree's folder>/<session id>.jsonl`: the model from
the `message.model` of its `assistant` lines, the effort from the `message.output_config.effort` of its
`api-request-blob` lines. A model that takes no effort shows none, and the entry says so.

The probe then runs each other caller once on 0.3.358, with the result it expects:

- `SdkTrustProbe.loadsProjectClaudeMd()` on the worktree: true.
- `SdkUsageSource.read()` and `readFull()`: a report each, and no `CLAUDE_SDK_SETTINGS_ARGV_DEPRECATED` warning.
- `SdkTranscripts.messages()` on the `opus` probe's session: not empty.
- `SdkCommandLists` on the worktree: a list of commands.

The four turns cost under $1 at list prices. The project's `CLAUDE.md` and the docs it loads are most of it.

A probe that shows `claude-opus-5-5` or `claude-sonnet-5-5` stops the build: the developer reports it blocked, since
the card's point is gone.

### Docs

- `docs/changelog/2027-01-01-agent-sdk-0-3-358.md`: the lead says the roles now run on Opus 5.6 and Sonnet 5.6. Its
  Detail holds the probe's table (alias, effort given, model and effort the transcript shows, session id), the smoke
  run's results, the two delivery changes, the account-switch variable, the skipped partial message and the subagent
  table. It also names what the probe didn't cover: the account switch itself, and the missing prices for Fable 5.1
  and Opus 5.
- `docs/architecture/tech-stack.md`: "tested with 0.3.358".
- `docs/follow-ups/effort-per-role-on-current-models.md`: its third paragraph says the sweep can start on 5.6, and
  cites the new entry. The file stays, since the sweep is still owed.
- Older changelog entries and specs that name 0.3.332 stay as they are: they record what was tested then.

## Open questions

- **Q:** Set `CLAUDE_CODE_DISABLE_UNCHECKED_ACTIONS_ERROR=1`, so a turn with an action auto mode couldn't check goes on
  as it did on 0.3.332? **Default:** no. On the subscription login the check runs. Where it can't, a stopped card with
  Retry says so, and a refused action that nobody sees is worse.
- **Q:** Keep the probe script in the repo, such as `npm run probe-models`, for the next SDK bump? **Default:** no.
  It runs real sessions that cost money, and the brief asks only for this card's check.
- **Q:** Set `settingsDelivery: "argv"` instead, to keep today's launch exactly? **Default:** no. `'argv'` puts the
  settings on the command line and is the path the SDK plans to drop. The smoke run checks `'initialize'` on both
  callers.

## Alternatives considered

- **Model IDs in the role files** (`claude-opus-5-6`). It would move the roles without the bump, but every new model
  would need an edit in the 19 Opus and Sonnet role files, and the brief keeps them out of scope.
- **`mcpServersDelivery: "argv"`** to keep the tester's browser on the command line. Rejected: it is the deprecated
  path, and the probe checks the new one.
- **Drop every `aborted` message, a Stop's too.** Rejected: after a Stop, the partial text is what the session said,
  and no retry follows.
- **Subagents at `medium`, at the developer's own `xhigh`, or at an effort per chunk in the plan.** Rejected in the
  Spec chat: you chose an effort from the card's size.
- **Clear the live streamed text when `SdkRunner` skips a cut-off message**, with a new `TurnHandlers` call and a live
  event for the card page, the project chat and the session feed. Rejected in the Spec chat: it spreads the card into
  the frontend for a rare case that clears itself when the retried block lands.
- **A throwaway card on the real hive after the landing.** It checks every lane but costs about $7 and a landing
  first. The brief chose the probe in Build.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One package bump, three option lines, one message rule in `SdkRunner`'s loop with two
  tests, one table in `roles/developer.md`, four comments and three docs, all on the session path. The spec settles every SDK change, so the build
  transcribes them, and the probe is a short script with a fixed table to check.
