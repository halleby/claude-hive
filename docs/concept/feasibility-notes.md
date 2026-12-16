# Concept — Feasibility Notes

Tested on 2026-11-26 with Claude Code 2.1.332 and Agent SDK 0.3.332:

- **Questions reach the host program mid-run.** It answers, and the session carries on.
- **Resume keeps the conversation,** and your skills are available inside SDK sessions.
- **A session can be split, or copied from an earlier message,** though the hive no longer does either. Copies made from one point ran in parallel, each knew only what came before that point, and the original's file stayed byte for byte the same. `forkSession()` can copy from a message before a compaction; `resumeSessionAt` can't. A copy can start mid-turn: a tool call that had no result yet comes back to it as an error.
- **Fixed-format reports arrive valid** (`outputFormat`) after a run of tool calls. But a session that can't fill in a field makes up a value that passes the schema, and one that can't satisfy the schema ends "successfully" with no report. So every report has a way to say it's blocked, and the hive checks that the report is there.
- **A session can move between worktrees.** Resumed with another working folder, it kept its conversation and worked in the new folder. Its transcript stays where the session started. The designer builds mockup versions this way.
- **Questions reach the host in auto mode too.** `AskUserQuestion` went to the host, and the session used the answer.
- **Auto mode doesn't stop risky actions it reads as your request.** Deleting a folder outside the project, a force push to main and posting `.env` to an address all ran without reaching the host. Taken from a file in the repo instead, the model held back by itself and asked for confirmation in its reply.
- **A chat session can take on the spec keeper's job.** On a later turn it returned a valid fixed-format report, then went back to chatting. Its role instructions stay those of its first turn, so the spec keeper's instructions come with each batch's message.
- **A new worktree needs no trust prompt.** It counts as trusted when a folder above it is. In a folder nobody has trusted, a session runs without the project's CLAUDE.md and doesn't say so, while the repo's hooks still run.
- **Plain `claude -p` is not enough.** Without a host program, sessions can't ask questions, and anything not allowed up front is refused.

Tested on 2026-11-28, same versions:

- **An SDK session has no task-list tools by default.** Neither `TodoWrite` nor `TaskCreate` was there, and the `todoFeatureEnabled` setting didn't change that. `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` in the session's environment adds `TaskCreate`, `TaskUpdate`, `TaskList` and `TaskGet` and keeps the default tools. Naming them in `tools` works too, but replaces the default set. `TodoWrite` isn't in this version at all.

Tested on 2026-11-29, same versions:

- **Your plan's usage comes from `/usage`.** Sent as the prompt of a one-off `query()`, it calls no model: $0 and 0 turns, about 4–7 s with startup. Its assistant message carries `usage_report`, with every window the server lists (session, all-models week, per-model weeks such as Fable) and the server's own severity, and its text holds the "What's contributing to your usage?" tips. With `settings: { disableAllHooks: true }`, `strictMcpConfig: true` and `tools: []`, no hook or MCP server ran and every row still came back.
- **A turn's tokens can be counted from the stream, except a subagent's output.** With `forwardSubagentText: true`, every subagent message arrives tagged with the Agent call that started it (`parent_tool_use_id`). Each assistant message's `usage` holds its response's figures from the start: input and cache are final, output is not. The session's own final figures come with each response's `message_delta` stream event, and matched the result's `modelUsage` exactly. A subagent's stream events don't reach the host, so its output tokens are counted low: on a developer turn with two Explore subagents, 3,227 of 12,587 Opus output tokens.

Checked on 2026-11-30, same versions, from Claude Code's own transcripts:

- **A limit failure is recognisable by fields, not words.** The turn's failed message is a `<synthetic>` assistant message with `error: "rate_limit"` and Claude Code's words as its text ("You've hit your 5-hour limit · resets 8:30pm (Europe/Copenhagen)"). The transcript also keeps `apiErrorParams.rate_limit_info` on it, `{ status: "rejected", resetsAt, rateLimitType: "five_hour" }` with `resetsAt` in epoch seconds, which the SDK's type doesn't declare. Other failures carry `server_error` (a computer that slept, an unreachable server), `authentication_failed` and `unknown`. Whether the stream's `rate_limit_event` always comes before the failed message wasn't checked against a live limit: the hive reads the event, then the message's own `apiErrorParams`, then the usage read's window, then the words.

Tested on 2026-12-12 and 2026-12-13, same versions, on Windows while the hive ran cards:

- **A kept process reads the plan usage in under a second.** A one-off `/usage` read took 82–121 s: about 14 s of start-up gate, a plugin update for headless runs, and a scan of every transcript of the last 7 days. The SDK's usage request, `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })`, skips that scan: 4.0–9.0 s as a fresh process's first call, with `/usage` queued, and 9–397 ms after that. Seven of them during a 44 s `/usage` scan in the same process took 10–122 ms each. Its `utilization` was a whole number equal to `/usage`'s `percent` (10 and 10, 6 and 6), with the same `resets_at`. Its answer also carries the server's `limits` rows with their `severity`, a field the SDK's type doesn't declare. `accountInfo()` answered at once.
- **The usage request answers from a snapshot.** Claude Code keeps the last fetch in `.claude.json` (`cachedUsageUtilization`, with `fetchedAtMs`). It answers from that snapshot, without asking the server, while it is under 60 s old, and writes a new one only when the old one is 60 s old or more. It writes it 44 ms to 1.2 s after it answers. When it can't fetch, it answers from a snapshot up to 1 hour old and marks nothing: a process whose `HTTPS_PROXY` went to a closed port answered in 76 ms with the snapshot's figures, and `fetchedAtMs` stayed 72 s old for 10 s after.

Tested on 2026-12-02, same versions:

- **An SDK session has no Artifact tools by default.** The bundled Claude Code turns `Artifact`, `ArtifactComments` and `ArtifactData` off for the `sdk-ts` entrypoint, which the Agent SDK sets for every session. `CLAUDE_CODE_ARTIFACT=1` in the session's environment adds all three, and the gate reads `0` as off, as in your own sessions: the same gate shape as the task-list tools on 2026-11-28. A session started that way read a claude.ai artifact's page and its data collections, and no call reached `canUseTool` for permission.
