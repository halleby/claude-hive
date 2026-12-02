# Artifact tools in hive sessions

Hive sessions start without `Artifact`, `ArtifactData` and `ArtifactComments`, the three tools that reach a claude.ai
artifact, so a card whose work reads one stops partway. The elicitor card "Input round from Maria" stopped at its first
build step for this reason. The cause is the Claude Code that the Agent SDK bundles: it turns the Artifact tools off
for SDK sessions unless `CLAUDE_CODE_ARTIFACT` is set in the session's environment. The fix sets that variable in the
environment `sessions/sdkRunner.ts` already passes to every `query()`, next to `PLAYWRIGHT_MCP_HEADLESS`, so every
session the hive starts gets the tools, as your own Claude Code sessions do. Every role file also gets one line on what
to do when a tool its work needs is missing: name it, and stop as blocked or ask you, never work around it.

## Outcome

**What you get:**

- Every session the hive starts has `Artifact`, `ArtifactData` and `ArtifactComments`, the same as your own Claude Code
  sessions: every role, project chats, and the one-off sessions (spec reviewer, committer).
- A session that can't do its job without a tool it doesn't have names the tool and stops as blocked, or asks you.
  When only part of the job needs the tool, it does the rest and names the tool and what it left undone. It never
  works around the gap or fails halfway.
- The cause is written down: a feasibility note in `CONCEPT.md` and this card's changelog entry.

**How to verify:**

- In Try it: start a new card into Refine and ask the product owner which Artifact tools it has and to read the
  database of the review page at https://claude.ai/artifact/86msHBm8qJauVWonKYpNA9. It names all three tools and
  shows what the database holds.
- In Try it: restart the hive with `CLAUDE_CODE_ARTIFACT=0` in its environment and ask the same thing in a new card.
  The product owner says the Artifact tools are missing, and its turn ends waiting on you. It doesn't try to fetch the
  page another way.
- The Role prompts page shows the missing-tool line in every role's instructions.
- After landing, not in Try it: once this card is on main and the elicitor card is back in Build, its developer gets
  past its first step, the check for the three tools.

## Key decisions

- **The tools come through the session's environment** (extends). `CLAUDE_CODE_ARTIFACT=1` joins the `env` that
  `SdkRunner.start` passes to every `query()`, beside `PLAYWRIGHT_MCP_HEADLESS` and `CLAUDE_CODE_ENABLE_TODO_TOOLS`.
  That variable is the gate's own switch in the bundled Claude Code 2.1.332, so there's no SDK upgrade and no change
  to `tools` or `allowedTools`.
- **Your own value wins** (diverges). `PLAYWRIGHT_MCP_HEADLESS` is always forced, but the hive passes
  `CLAUDE_CODE_ARTIFACT` from its own environment when that is set and not empty, and `1` otherwise. Starting the hive
  with `CLAUDE_CODE_ARTIFACT=0` turns the tools off for every hive session, as it does in your own sessions.
- **Every runner session, no per-role switch** (reuses). Every session that goes through `SdkRunner` gets the tools:
  every role, project chats, the committer and the spec reviewer. It's not a `ROLE_TURNS` flag like `taskTools`. The
  trust probe and the `/usage` read don't use the runner, run with `tools: []`, and stay as they are.
- **The missing-tool rule is a line in each role file** (reuses). Each role is told what it may do with
  `AskUserQuestion` in its own file, so the new line goes there too, worded to that role's own way out: a `blocked`
  report, a question, or a talk turn that ends `waiting`. Plain code doesn't check for missing tools.
- **Permission requests take the existing paths** (reuses). If auto mode passes an Artifact call on to `canUseTool`,
  it's handled as any tool's is now: a permission item in a card's chat lane, an Approve item in a hands-off lane,
  denied in a project chat, allowed for the committer.
- **The cause is a feasibility note** (extends). `CONCEPT.md`'s Feasibility Notes get a "Tested on 2026-12-02" entry
  beside the 2026-11-28 note on task-list tools. The same gate shape (off by default in SDK sessions, on with an
  environment variable) is recorded for the next one.

## Goals

- A card that reads or answers through a claude.ai artifact can do it in any lane.
- Hive sessions get the same tools as your own Claude Code sessions on the same login.
- A missing tool ends a turn early and plainly, with the tool named.

## Non-goals

- Anything in the elicitor repo. That card's spec already stops when the tools are missing and goes on when they're
  there.
- Moving the elicitor card back to Build, and its spec's new review and sign-off. You do both once this card is on
  main.
- A check by the hive when a session starts, or a line on the card when the tools are missing.
- Upgrading the Agent SDK or Claude Code: 2.1.332 already has the three tools.
- New role instructions on when to publish or change an artifact. The tools are simply there.

## Design

### Why hive sessions lack the tools

The bundled Claude Code decides whether the Artifact tools exist from a chain of reasons, read in this order:

1. `third_party_provider`: the login isn't Anthropic's own.
2. `essential_traffic_only`: non-essential traffic is switched off.
3. `artifact_env_off`: `CLAUDE_CODE_ARTIFACT` is `0`, `false`, `no` or `off`.
4. `sdk_default_off`: the entrypoint is an SDK one (`sdk-ts`, `sdk-py`, `sdk-cli`), the GitHub action or `mcp`, and
   neither `CLAUDE_CODE_ARTIFACT` nor `CLAUDE_CODE_BRIDGE_CHILD_ARTIFACT` is `1`, `true`, `yes` or `on`.

After that, a feature flag on the account and an admin policy decide. Those are the same for hive sessions and your
own, since both run on the same login. The Agent SDK sets `CLAUDE_CODE_ENTRYPOINT=sdk-ts` for every session it starts,
so every hive session stops at reason 4.

Checked on 2026-12-02:

- This spec writer session runs with `CLAUDE_CODE_ENTRYPOINT=sdk-ts`, has no `CLAUDE_CODE_ARTIFACT`, and has none of
  the three tools.
- A bare `query()` from the backend package on the same login listed no Artifact tool in its `init` message. The same
  call with `CLAUDE_CODE_ARTIFACT=1` listed `Artifact`, `ArtifactComments` and `ArtifactData`.
- A Sonnet session started that way, with the variable and allowed only the Artifact tools and `ToolSearch`, read the
  review page. `Artifact` `read` returned the page, and `ArtifactData` `list` returned its `reviews` (13 rows),
  `decisions` (16) and `followups` (23) collections. It wrote nothing. No call reached `canUseTool` for permission,
  under the default permission mode. The rows' contents aren't recorded here.

What's left is a session started through the hive's own runner. That's the first How-to-verify check, which you run in
Try it.

### The runner

`SdkRunner.start` already builds `env` from `process.env` and adds `PLAYWRIGHT_MCP_HEADLESS`. It adds
`CLAUDE_CODE_ARTIFACT` beside it: the hive's own value when that is set and not empty, otherwise `"1"`. An empty value
counts as unset, because Claude Code reads an empty value as "not on", so passing it on would turn the tools off by
accident. The comment above `env` says why the variable is there and that the account's own gate still applies.

Each turn is its own Claude Code process, started with that turn's environment. So once the hive restarts with this
change, the tools reach every new turn, including resumed sessions. The elicitor card's developer gets them on its next
turn, even though it started before. Role instructions are different: they're recorded at a session's first turn, so
the missing-tool line reaches only sessions that start after the change.

Subagents get whatever their agent type allows. Claude Code's `general-purpose` agent has every tool. `Explore` and
`Plan` leave out the Artifact tools. The hive doesn't change that.

### What a role does when a tool is missing

Every file in `roles/` gets one line, placed next to its existing rule on blocking or asking. The core is the same
everywhere: if the work needs a tool the session doesn't have (an Artifact tool to read a claude.ai artifact, for
example), don't work around it, for example by fetching the page another way or guessing what it holds. Check for the
tool before starting the part of the work that needs it, and name the tool when you stop.

Stop only when the turn's job can't be done without the tool. When only part of it needs the tool, do the rest, leave
that part undone, and name the tool and what went unchecked in the report's summary or notes, or in the reply. A
reviewer that can check everything but one artifact finishes the round and says which artifact it couldn't read. The
existing "only if" rules on `blocked` stay as they are: `reviewer.md` blocks only if it can't review at all,
`setup.md` only if nothing can be done, and `committer.md` only if it can't read the spec or the changes at all.

When the whole job needs the tool, the way out depends on the role:

| Roles | When a tool is missing |
| --- | --- |
| `product-owner`, `designer`, `spec-writer` | Say in the reply which tool is missing and what it would have done, and end the turn `waiting`, with the tool named in `waitingFor`. Or ask with `AskUserQuestion` for something that stands in for it, such as an export. |
| `project-chat` | Say it in the reply, or ask, as above. It has no `set_status`. |
| `planner`, `developer`, `spec-amender` | Report `blocked` with the tool named, or ask with `AskUserQuestion` when you can't go on without an answer, as the role already allows. |
| `reviewer`, `setup`, `committer`, `spec-reviewer`, `spec-keeper`, `feedback-reader`, `idea-draft`, `phases-draft` | Report `blocked` with the tool named. These roles can't ask. |

In the same edit, `designer.md`'s "No session can open claude.ai, so close the gap a link leaves" narrows to "No
session can open Claude Design". Once sessions can read a claude.ai artifact, that sentence is no longer true, and it
would send a designer given an artifact link to ask for exports instead of reading it.

The Role prompts page reads the role files, so the line shows there with no page change.

### Docs

- `ARCHITECTURE.md`, Sessions: a line on the environment every turn gets (`PLAYWRIGHT_MCP_HEADLESS`,
  `CLAUDE_CODE_ARTIFACT` with your own value first, and `CLAUDE_CODE_ENABLE_TODO_TOOLS` for `taskTools`). Roles: the
  bullet that says every role is told to ask with `AskUserQuestion` also says what each role does when a tool is
  missing.
- `CONCEPT.md`, Feasibility Notes: "Tested on 2026-12-02": an SDK session has no Artifact tools by default, and
  `CLAUDE_CODE_ARTIFACT=1` adds `Artifact`, `ArtifactComments` and `ArtifactData`.
- `docs/changelog/2026-12-02-artifact-tools-in-hive-sessions.md`: the cause, and its connection to
  `2026-12-01-headless-playwright-in-hive-sessions`. It says what was checked before the build (the bare session's
  read in this spec's "Checked on 2026-12-02") and at build time (the tests and typecheck), and that the check through
  the hive's own runner is left for Try it.

## Open questions

- **Q:** In a project chat, `canUseTool` denies every tool call that auto mode passes on ("A project chat doesn't
  change anything"), which would deny an Artifact read too, if auto mode ever sent one there. Should read-only Artifact
  calls be allowed in a chat? **Default:** no change for now. A read that auto mode allows never reaches `canUseTool`,
  and no call has been passed on in tests so far. Revisit if a chat is ever refused a read.
- **Q:** Should the developer role say that `Explore` and `Plan` subagents don't have the Artifact tools, so artifact
  reads stay with the lead or a `general-purpose` subagent? **Default:** no. The elicitor card's tool check runs in the
  lead, and a subagent that finds a tool missing reports it back.
- **Q:** Should the Role prompts page show the environment variables a session gets? **Default:** no. The page shows
  instructions, and `ARCHITECTURE.md` lists the environment.

## Alternatives considered

- **`CLAUDE_CODE_BRIDGE_CHILD_ARTIFACT`.** The gate accepts it too, but it's named for a bridge child process, which a
  hive session isn't. The plain variable is the one that also turns the tools off (`0`), so it gives you both
  directions.
- **Naming the tools in `tools` or `allowedTools`.** That isn't the gate's switch, and `tools` replaces the default
  tool set (the 2026-11-28 note on task-list tools).
- **A `ROLE_TURNS` flag, like `taskTools`.** Rejected in Refine: every session gets the tools, as your own sessions do.
- **One shared block that the runner appends to every session's instructions.** It's one place to edit, but the right
  way out differs by role (a `blocked` report, a question, or `waiting`). It also wouldn't show on the Role prompts page
  without more code, and the repo keeps each role's rules in its own file.
- **Always forcing `1`, as `PLAYWRIGHT_MCP_HEADLESS` is.** That would override `CLAUDE_CODE_ARTIFACT=0`, which turns the
  tools off in your own sessions, and break "the same as your own sessions".
- **Any missing tool blocks the whole turn, or a split by role.** Rejected in review: either one throws away a
  reviewer's whole round, or setup's, over one part it could leave undone and name.
- **The developer runs the live check in Build, or no check before Try it.** Rejected in review. The read was proven
  with a bare SDK session before sign-off instead, and the check through the hive's runner stays yours in Try it.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The runner change is one line. The rest is fifteen one-line edits to the role files,
  whose wording depends on each role's existing way out, one sentence in `designer.md`, and three docs. The live checks
  are yours in Try it and after landing, not the builder's. Briefing a subagent for the role lines would take about as
  long as writing them.
