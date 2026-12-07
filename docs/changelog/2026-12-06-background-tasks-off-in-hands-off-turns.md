# Background tasks off in hands-off turns

Every turn that ends with a report now runs with `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` and
`BASH_MAX_TIMEOUT_MS=1800000` (`HANDS_OFF_ENV` in `sessions/sdkRunner.ts`). Such a turn can't start a subagent or a
command in the background, a command that hits its timeout stops, and a full test run fits in one foreground call.
This makes the rule of `2026-12-06-hands-off-roles-wait-for-their-background-work` a switch. Talk turns and project
chats keep background tasks.

## Detail

- **Live check, 6 December 2026, through `SdkRunner` itself,** on Sonnet in this card's worktree, with SDK 0.3.332.
  A control turn without `outputFormat` ran first (session `dabfe76f`), then a report turn (session `51f892d2`). The
  times come from each turn's transcript.

  | Check | Report turn | Control turn |
  | --- | --- | --- |
  | Bash, `run_in_background: true`, a 15 s `node -e` timer | Refused in 0.02 s: InputValidationError, "An unexpected parameter `run_in_background` was provided". Nothing ran. | Started background task `boztm1xb6`, returned in 1.4 s |
  | `npm test`, `timeout: 1800000` | Ran to its end inside the call in 596.9 s, not interrupted. Backend 103 files (2238 passed, 5 skipped), frontend 147 (2681 passed), shared 15 (159 passed). | Not run |
  | `sleep 660`, `timeout: 900000` | Ended by itself after 660.4 s, inside the call | Not run |
  | `node -e "setTimeout(()=>{},30000)"`, `timeout: 5000` | Stopped at its timeout: exit code 143, "Command timed out after 5s", returned in 6.1 s | Moved to the background as `b7q17dsqy` (`timedOutAfterMs: 5000`), returned in 5.2 s |
  | Agent, `run_in_background` left out (general-purpose, Haiku) | Returned `status: completed` with its result ("claude-hive") in 10.1 s, 10 s before the report | `status: async_launched`, returned in 0.4 s |
  | A `node -e` http server on port 5207: start, `curl` probe and stop, in one foreground command | "probe: hive-ok", "server stopped", in 0.8 s | Not run |
  | The next command: does anything answer or listen on 5207? | "nothing answers", "nothing listens", in 0.7 s | Not run |

- **The report turn's session made the timeout call and the Agent call in one message,** though it was told to make
  one call at a time. Both still behaved as above: the timeout call was stopped, and the Agent call waited for its
  subagent.
- **`npm test` took just under the old 600000 ms ceiling.** So the 30-minute ceiling is shown by `sleep 660` alone.
- **The control turn didn't end at its reply.** It got each background task's notification and wrote more until all
  three had settled, 27 s after its last call returned. This was not checked with work that runs longer.
- **The bundled Claude Code blocks a standalone `sleep` of 25 s or more** only while background tasks are on. So
  `sleep 660` runs in a report turn, and the timeout check uses a `node -e` timer.
- **Forced, not defaulted:** both values win over the hive's own environment on a report turn, unlike
  `CLAUDE_CODE_ARTIFACT`. A report turn that ends while its work runs always fails, so no setting should allow it.
- **`BASH_DEFAULT_TIMEOUT_MS` stays unset** (2 minutes), so a hung command without a `timeout` still stops soon.
- **Still open:** a shell `&`, the Workflow, Monitor and cron tools, and a hands-off turn without a report, such as the
  spec writer's turn that applies a review. Workflow stays on, since a developer whose spec says ultracode needs it.
- **`roles/shared/hands-off.md`** keeps its rule as a second guard, with the limit raised to 1800000 ms, and tells
  every hands-off role to start, probe and stop a server for a check inside one foreground command, then check that
  its port is free.
- **The check script wasn't committed.** It started the runner detached with PowerShell's `Start-Process`: a process
  started with a shell `&` ended with the developer's Bash call on Windows.
