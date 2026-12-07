# Hands-off turns can't start background work

A hands-off session can start a subagent or a command in the background and end its turn to wait. The runner ends
the input at the result, so the Claude Code process exits, and the turn ends with no report or a forced `blocked`
(4 turns on `e3c84ff2`, 1 build on `fce2cd2a`). Since 6 December `roles/shared/hands-off.md` forbids it, but a session
can ignore the rule (`docs/changelog/2026-12-06-hands-off-roles-wait-for-their-background-work.md`). This card makes
the rule a switch: `SdkRunner` gives every turn that ends with a report `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, and
`BASH_MAX_TIMEOUT_MS=1800000` so a full test run still fits in one foreground command. A live SDK turn proves both
before the card lands.

## Outcome

**What you get:**

- A planner, developer, reviewer, tester, seeder, setup, keeper or other report turn can't use Claude Code's
  background tasks: no subagent or command with `run_in_background`, and no command moved to the background at its
  timeout.
- A foreground command in such a turn can run for up to 30 minutes, so a full test run finishes inside the turn.
- Talk turns (product owner, designer, the spec writer's chat) and project chats keep background tasks as today.

**How to verify:**

- The changelog's live-check record, made by the developer in Build, shows: in the report turn a Bash call with
  `run_in_background: true` doesn't start a background task. In the control turn without a report, it does.
- The live-check record shows: the report turn runs the full `npm test` with `timeout: 1800000` to its end. A
  `sleep 660` with `timeout: 900000` ends by itself after 11 minutes. `node -e "setTimeout(()=>{},30000)"` with
  `timeout: 5000` is stopped at its timeout. In the control turn the same call moves to the background.
- The live-check record shows: the report turn's subagent, called with `run_in_background` left out, returns its
  result inside its Agent call, before the turn's report. In the control turn the same call starts a background task.
- The live-check record shows: the report turn starts a server on a card port, probes it and stops it in one
  foreground command. The next command finds the port free.
- The changelog entry lists each of these results with its time, and `ARCHITECTURE.md` names both variables.

## Key decisions

- **Keyed on `outputFormat`** (extends). The runner adds both variables when `request.outputFormat` is set, beside
  `taskTools`' `CLAUDE_CODE_ENABLE_TODO_TOOLS`. "Ends with a report" is the one fact the runner already knows, and it
  is what made the failure: the SDK asks for the report as soon as the turn stops. No role list to keep in step.
- **Per turn, not per session** (reuses). Each turn is its own process, so a rider turn (spec keeper, feedback
  reader, spec amender, idea and phases drafts) gets the switch, and the spec writer's or project chat's own chat
  turns in the same session don't.
- **Forced values** (diverges). `CLAUDE_CODE_ARTIFACT` lets the hive's own value win. These two don't: a report turn
  that ends while its work runs always fails, so no setting of the hive's environment should allow it. A talk turn
  still passes the hive's environment on as it is.
- **A 30-minute ceiling, no new default** (new). `BASH_MAX_TIMEOUT_MS=1800000` raises the most a command may ask
  for. `BASH_DEFAULT_TIMEOUT_MS` stays unset (2 minutes): a session still passes `timeout` for a long command, as
  `hands-off.md` tells it, and a hung command without one stops soon.
- **A timed-out command stops** (new). The SDK's Bash output type has
  `timedOutAfterMs`, "the command hit its timeout and was auto-backgrounded". So today a full test run past 10 minutes
  probably turned into background work by itself. With the switch it must stop at its timeout instead. The live turn
  checks it.
- **The instruction stays** (reuses). `roles/shared/hands-off.md` keeps its rule as a second guard, with the limit
  raised to 1800000 ms, so a session doesn't waste a call on a parameter it can't use.
- **A server for a check lives inside one foreground command** (new). The switch takes away the only way to keep a
  server up across tool calls. Setup checks its start commands on every card, and the seeder, developer and reviewer
  may run the app. So every hands-off role is told to start, probe and stop a server in one command. The live turn
  proves it on Windows, and a failure there stops the switch shipping.
- **Proved in a live turn through `SdkRunner` itself** (new). Tests never call the real API, so a one-off script
  runs the real runner once. The developer runs it detached from its own turn. Its results go in the changelog; the
  script isn't committed.

## Goals

- No report turn can use Claude Code's background tasks: Bash and Agent `run_in_background`, and the move to the
  background at a timeout.
- A full test run fits in one foreground command.

## Non-goals

- What the switch leaves open: a shell `&` (which the one-command server check uses), the Workflow, Monitor and
  cron tools, and hands-off turns without a report, such as the spec writer's turn that applies a review.
- Background tasks in talk turns and project chats: they keep them.
- Detecting a turn that ended while its own background work still ran, and resuming it.
- Changing how the runner ends a turn's input after the result.
- Splitting or speeding up the test suite.

## Design

**The runner.** In `SdkRunner.start` (`packages/backend/src/sessions/sdkRunner.ts`), the `env` object grows one
spread, and the comment above it says why:

```ts
env: {
  ...process.env,
  PLAYWRIGHT_MCP_HEADLESS: "true",
  CLAUDE_CODE_ARTIFACT: process.env.CLAUDE_CODE_ARTIFACT || "1",
  ...(request.taskTools ? { CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" } : {}),
  ...(request.outputFormat ? HANDS_OFF_ENV : {}),
},
```

`HANDS_OFF_ENV` is `{ CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1", BASH_MAX_TIMEOUT_MS: "1800000" }`, exported for the
test. Both names are in the bundled SDK's list of known variables (`sdk.mjs`, 0.3.332), and `sdk.d.ts` says
`backgroundTasks()` throws while `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` is set. The trust probe and the `/usage` read
don't use the runner, and don't get them.

**The runner test.** `sdkRunner.test.ts`'s "SdkRunner environment" block gets one case. It stubs both variables
unset, then checks that a request with an `outputFormat` gets `"1"` and `"1800000"`, and one without gets neither.

**The live check.** A one-off script in the scratchpad imports `SdkRunner` and runs one turn in the worktree on
Sonnet, with a small `outputFormat` (`status`, and one result line per step). The message asks for each step from
How to verify in order, each with its own Bash call or Agent call, and the result of each in the report. The timeout
step uses a command that doesn't start with `sleep`, since the bundled Claude Code stops a `sleep` at its timeout even
while background tasks are on. The Agent call leaves `run_in_background` out, never `false`, since agents run in the
background by default (`sdk-tools.d.ts`). A second turn without `outputFormat` is the control. It repeats the
`run_in_background: true` Bash call, the timeout step and the Agent call, and records that there the command moves to
the background at its timeout and the subagent runs as a background task. The report turn also starts a `node -e`
http server on one of the card's ports, probes it with `curl` and stops it, in one foreground command. Its next
command checks that nothing listens on the port. The times come from the turn's tool calls. If a variable or the
server step doesn't do what it should, the developer reports a spec issue, and the card doesn't ship the switch on a
guess.

**Running it.** The developer runs the script detached from its own turn, since its own foreground call stops at 10
minutes under the hive on main:

1. Start the script from the shell in `packages/backend`: `npx tsx <script> > <log> 2>&1 &`. The script writes a
   result file when it ends, on a failure too.
2. Wait for the result file in foreground calls of under 10 minutes each, such as
   `until [ -f <result> ]; do sleep 5; done` with `timeout: 590000`. Repeat the call until the file exists.
3. Read the result file and the log. Only then write the report.

**Docs, written with the change:**

- `ARCHITECTURE.md`, The environment: the two variables for a turn with a report, the 30-minute limit, and that a
  timed-out command then stops. The `query()` block's `env` comment names them too.
- `ARCHITECTURE.md`, Roles, the "Instructions are appended" bullet: the hands-off roles are told never to use
  `run_in_background` and to wait for all their work before the report, and the runner enforces it.
- `roles/shared/hands-off.md`: "a `timeout` of up to 1800000 ms", and one line for every hands-off role: to check a
  server, start it, probe it and stop it inside one foreground command, and check that its port is free before the
  report.
- `docs/changelog/2026-12-06-background-tasks-off-in-hands-off-turns.md`, citing
  `2026-12-06-hands-off-roles-wait-for-their-background-work`: the switch, and the live check's results and times.

## Open questions

- **Q:** Should the live check's result also go in `CONCEPT.md`'s Feasibility Notes, where earlier live SDK checks
  are? **Default:** no, the changelog only, as the brief says.

## Alternatives considered

- **Instructions only** (today). Sessions ignore them; the evidence is in the earlier changelog entry.
- **Refuse `run_in_background` in `canUseTool`.** Auto mode decides most calls without reaching `canUseTool`, so it
  can't catch them all.
- **Every turn.** Talk turns get a next message from the person, which shows them their background results, so they
  keep the feature.
- **The person runs the live check** from a terminal, with the script under `scripts/`. Rejected: it costs the
  person 20 minutes, and the card stays hands-off.
- **The person starts the hive with `BASH_MAX_TIMEOUT_MS=1800000`** before Build. Rejected: it needs a hive restart
  for one card.
- **Ship the switch even if the server step fails,** with a `docs/CLAUDE_TODO.md` item. Rejected: setup would then
  have no way to check its start commands, on any card.
- **Leave setup and the seeder out** through a `ROLE_TURNS` flag. Rejected: it reopens the failure for two roles,
  against the Refine answer "every turn with a report".
- **Switch off Workflow and cron too** (`CLAUDE_CODE_DISABLE_WORKFLOWS`, `CLAUDE_CODE_DISABLE_CRON`). Rejected: a
  developer whose spec says ultracode needs Workflow.
- **Keep the Goal's wider words.** Rejected: the switch doesn't give them.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** One spread in `sdkRunner.ts`, one test, three docs and a changelog entry, plus the live
  check, whose results the docs depend on. The live turn runs about 20 minutes on Sonnet, started detached as
  Design says, and uses few tokens.

## Amendments

- 2026-12-07: How to verify bullets 1 to 4 now read the developer's live-check record in the changelog. The tester's
  turn can't run a live SDK turn and a control turn, and the person chose that the developer runs the check.
