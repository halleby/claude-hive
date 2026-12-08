# Claude Hive — Architecture

## Overview

Claude Hive is a local web app. A Node backend runs on your Mac and drives every Claude session through the Claude Agent SDK, and a React page in your browser shows the board. The backend's parts split along one line: **plain code decides where things go, and Claude sessions do the work and the judging.**

- The **board engine** moves cards between lanes by fixed rules. No model routes work.
- Every Claude session, whether a lane's role or a manager, is started by the **session runner**. It runs on the Agent SDK as an ordinary Claude Code session.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                             Browser (React)                                             │
│                               Home · Board · Card · Tokens · Lane history                               │
│                             Projects · Project chats · Role prompts · Usage                             │
└─────────────┬───────────────────────────────────────────────────────────────────────┬───────────────────┘
              │                                                                       ▲ SSE: live events
              ▼ REST: moves, chat, comments, answers, sign-off                        │
              │                                                                       │
┌─────────────┴───────────────────────────────────────────────────────────────────────┴───────────────────┐
│                                     Hive backend (Node, localhost)                                      │
│                                                                                                         │
│ ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐  │
│ │ Board engine         │  │ Question router      │  │ Spec keeper          │  │ Review gate          │  │
│ │ lanes, moves,        │  │ chat lanes → page,   │  │ spec writer session, │  │ blind review,        │  │
│ │ loop guard           │  │ else manager ladder  │  │ one turn per batch   │  │ spec hash            │  │
│ └───────────┬──────────┘  └───┬──────────────────┘  └──────────────────────┘  └──────────────────────┘  │
│             │                 │                                                                         │
│             ├─────────────────┘                     every session goes through                          │
│             ▼                                       the session runner                                  │
│ ┌───────────┴──────────┐  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐  │
│ │ Session runner       │  │ Git service          │  │ Preview service      │  │ History              │  │
│ │ start · resume ·     │  │ worktrees,           │  │ ports, running apps, │  │ events, lane diffs,  │  │
│ │ stop · canUseTool    │  │ checkpoints, ship    │  │ local data set aside │  │ archive · SQLite     │  │
│ └───────────┬──────────┘  └───────────┬──────────┘  └──────────────────────┘  └──────────────────────┘  │
│             │                         │                                                                 │
│             │                         │             SQLite and archive: ~/.claude-hive/                 │
│             │                         │                                                                 │
└─────────────┼─────────────────────────┼─────────────────────────────────────────────────────────────────┘
              │                         │
              ▼                         ▼
 Claude Code sessions,            <repo>/.claude/worktrees/<card>
 one process per                  branch hive/<card>, one per card
 running turn
```

- **Board engine:** Lanes, card moves, round limits and the loop guard.
- **Session runner:** Starts, resumes and stops sessions, applies each role's instructions and model, and catches questions through `canUseTool`.
- **Project chats:** A project's chat sessions, with no card and no lane: their own tables, turn loop and drafts.
- **Question router:** Questions in the chat lanes go straight to the page; those in hands-off lanes go to the manager ladder.
- **Spec keeper:** Judges each batch of spec issues as a new turn in the spec writer's session, which carries on after sign-off.
- **Review gate:** Runs the blind spec review and tracks the spec's hash, so sign-off is only possible on reviewed text.
- **Git service:** Worktrees, setup, checkpoints, bringing in main, and Ship.
- **Preview service:** Gives each card's app its own port, starts and stops it, and sets a card's local data aside while the tester's app runs.
- **History:** Every event on every card, each lane's changes, and the archive at Done.
- **Notifier:** Sends a macOS notification or a Windows toast for each new Home entry, each project chat question and the plan's usage limit, and Web Push to paired phones.
- **Usage history:** Counts every Claude Code session on this PC, terminal and hive alike, for the Usage page.
- **Remote access:** Lets a paired phone in over NordVPN Meshnet while Settings' switch is on.
- **Restart:** Brings the hive's own checkout up to origin/main from its page, and restarts it.

In `docs/architecture/parts.md`: what each part does, in full, and what every live event carries.

**REST** carries everything you do, and **SSE** (Server-Sent Events) pushes everything that happens. The page keeps one SSE connection open.

## Project Structure

In `docs/architecture/project-structure.md`: the repo's folders and what each holds, and the runtime data outside the repo.

## Roles

A role is a Markdown file in `roles/`: settings at the top, instructions below. It's the same shape as Claude Code's own agent files.

| Role | Lane | Model | May change (told in its instructions) | Session kind |
| --- | --- | --- | --- | --- |
| `product-owner` | Refine | Opus | Nothing in the repo; writes the card's brief, sizes it and recommends its route | Conversation |
| `setup` | Refine, in the background | Sonnet | Only git-ignored local files, through the hive's copy tool, and dependencies; never tracked files | Work, new for each run |
| `designer` | Mockup | Opus | Only its mockup folder, `docs/mockups/<card>/` | Conversation |
| `spec-writer` | Spec | Opus | Only the spec file | Conversation, carried on after sign-off as the spec keeper |
| `spec-keeper` | Spec, then the lane the card is in | Opus | Only the spec file | Instructions that ride in the spec writer's session, sent at the top of each keeper message |
| `feedback-reader` | Try it | Opus | Nothing; reads your Send back feedback | Instructions that ride in the spec writer's session, sent at the top of the pick's message |
| `spec-amender` | Spec | Opus | Only the spec file | Instructions that ride in the spec writer's session, sent at the top of each amendment's message |
| `planner` | Plan | Opus | Nothing in the repo; writes the card's plan | Work |
| `developer` | Build | Opus, as the lead; each chunk on its own model through subagents | Code, in the card's worktree | Work |
| `reviewer` | Check | Opus | Nothing | Work, new for each round |
| `tester` | Check | Sonnet | Nothing in the repo; uses the app in a headless browser as a person would, and what it saves in the app is put back when its turn ends | Work, new for each round, with the `browser` tools |
| `seeder` | Check, or Try it when no tester ran | Sonnet | Only the app's data in the worktree, in `.hive-data/` or a git-ignored data file setup copied; never tracked files | Work, one session for each start of the card, resumed by Retry and Prepare test data again |
| `manager` | any hands-off lane | Sonnet | Nothing; uses the hive's lookup tools | One-off, one for each question |
| `project-chat` | A project's chat, not a lane | Opus | Nothing in the repo; adds ideas to its project through `add_idea` when the person asks; reads the person's checkout | Conversation, one per chat, run in the project's folder |
| `idea-draft` | A project's chat, not a lane | Opus | Nothing | Instructions that ride in the chat's session, at the top of each draft message, with the report `IDEA_DRAFT_SCHEMA { status, reason, title, text }`, listed in `ROLE_TURNS` |
| `phases-draft` | A project's chat, not a lane | Opus | Nothing; plans nothing of its own | Make it phases: instructions that ride in the chat's session, at the top of the draft message, with the report `PHASES_DRAFT_SCHEMA { status, reason, phases: [{ title, text }] }`, listed in `ROLE_TURNS` |
| `spec-reviewer` | Spec | Fable | Nothing; reads only the spec file and `review.md` | One-off, blind; kept on disk for the card's Sessions page, never resumed |
| `committer` | Ship | Sonnet | Nothing; writes the commit message a card lands with | One-off; kept on disk for the card's Sessions page, never resumed |

- **One developer per card.** When the spec's Implementation strategy calls for several agents, the developer session runs them as its own subagents. So a card has one developer report, one session to resume, and one session committing in its worktree.
- **The developer is always Opus.** It does the plan's Opus chunks itself and gives each chunk on another model to a subagent on that model, through Claude Code's Agent tool. It merges, integrates, tests and reports on every card.
- **Every session has the same full access,** in Claude Code's auto mode, which the runner sets itself. A role's limits are only in its instructions: they say what the session is and whether it may change code. A reviewer doesn't edit because it's told not to, and nothing else stops it. A per-role permissions policy is parked.
- **What a role gets beyond its file** is in one table, `ROLE_TURNS` in `hive.ts`: the spec-format files appended after its instructions, the report schema its turns end with, the hive's own tools it's offered, whether Claude Code's task-list tools are switched on (the developer's are, for its checklist), and `ridesIn`, the role whose session carries a rider's text in its message (`spec-writer` for the spec keeper, feedback reader and spec amender; `project-chat` for the two drafts), which the Role prompts page shows. Every turn is started from it, and the Role prompts page reads it too, so the page shows what sessions really get. The product owner's tools are `write_brief`, `size_card` and `set_status` (`ROLE_TURNS["product-owner"].tools`). `size_card` also takes `skip`, the lanes the route leaves out (see Size and route). The project chat's one tool is `add_idea` (`ROLE_TURNS["project-chat"].tools`), which `ProjectChats` binds to the chat on every turn, draft turns too, and which adds through `Hive.addIdeaFromChat` (`docs/specs/2026-12-08-project-chat-adds-ideas-when-you-ask.md`).
- **The tester's browser** (`ROLE_TURNS.tester.browser`, `docs/specs/2026-12-02-tester-in-check-for-web-apps.md`). `browser: true` gives a turn a `browser` MCP server of its own, `browserServer()` in `sessions/sdkRunner.ts`: `@playwright/mcp` 0.0.86, found with `require.resolve` and run with the hive's own Node and its `cli.js`, never through `npx` or a shell, with `--headless --isolated --output-dir` (a folder in `os.tmpdir()` per run, removed when the run ends). `mcpOptions()` also sets `strictMcpConfig`, so none of your MCP servers reach a tester turn. Playwright opens the installed Google Chrome and nothing is downloaded. Only the page tools in `BROWSER_TOOLS` are allowed without a check. `browser_run_code_unsafe` and `browser_file_upload` (`BROWSER_REFUSED`) reach past the page, so `canUseTool` refuses them for the tester. Nobody watches a tester turn, so no tool of it may wait on a person. The seeder has no browser.
- **Instructions are appended** to Claude Code's own system prompt. The project's `CLAUDE.md` and settings still apply (`settingSources: ["user", "project", "local"]`). A role's instructions are its file's text, then each file in `roles/shared/` whose front matter names it (`title`, `summary`, `roles`), in file-name order: `talk.md` for the roles with `set_status`, `hands-off.md` for the roles with a report, `sizing.md` for the roles that size work, `writing.md` for every role but the committer: ASD-STE100's rules in their pragmatic form, for the text the person reads. Nothing checks the text. `loadRole` and `listRoles` (`sessions/roles.ts`) add them, so the system prompt, a rider's message and a chat's draft message all get the whole text; `Role.own` keeps the file's text for the Role prompts page. A shared file that can't be read, has no front matter, an empty title, summary or roles, or names a role with no file gives every role its error, so a turn fails before it starts (`docs/specs/2026-12-03-review-the-role-instructions.md`). The shared files come before `ROLE_TURNS`' spec-format files and the rulebook block. They are recorded at a session's first turn, so a changed role file reaches only new sessions. A project's rules for every role and for the session's own role come last, after `ROLE_TURNS`' spec-format files, as a `# This project's rulebook` block in `extraInstructions`; with no rule, the request is as it was (see Git, Project rulebook). Every role is told to ask questions with `AskUserQuestion`, never in its reply: a question in prose ends a hands-off turn with nobody to answer it. The talk roles get that rule from `talk.md` and the hands-off roles from `hands-off.md`; the project chat keeps its own. `hands-off.md` also tells the hands-off roles never to use `run_in_background`, to wait for all their work before the report, to give a long command a `timeout` of up to 1800000 ms, and to start, probe and stop a server for a check inside one foreground command; the runner enforces the first through `HANDS_OFF_ENV` (see Sessions, The environment). Every role is also told what to do when a tool its work needs is missing, such as an Artifact tool: name it, and never work around it. When only part of the work needs it, the role does the rest and names what it left undone. Otherwise the talk roles end their turn `waiting`, with the tool in `waitingFor`, or ask for a stand-in; the project chat says so or asks; and the hands-off roles report `blocked`, while the planner, developer and spec amender may ask when they can't go on without an answer (`docs/specs/2026-12-02-artifact-tools-in-hive-sessions.md`).
- **The spec format** is read from `~/.claude/skills/spec-format/`. `format.md` goes to the spec writer and the planner. The "For the reviewer" part of `review.md` goes to the spec reviewer.

## Sessions

In `docs/architecture/sessions.md`: how a turn runs, the kinds of session, counting tokens, API failures and the limit hold, ready or waiting, size and route, role reports, Pause, Check's tester and seeder, and Park.

## Card Moves

In `docs/architecture/card-moves.md`: every move a card makes, as a table: the lane it's in, the event, and where it goes.

## Lane Actions

In `docs/architecture/lane-actions.md`: what you can do to a card in each lane, defined once in `laneActions.ts`, and how the card page and Home read it.

## Questions and Permissions

In `docs/architecture/questions-and-permissions.md`: where a session's question goes in each lane, Chat about this, the permissions auto mode passes on, and the manager ladder.

## Restarts and Long Waits

In `docs/architecture/restarts-and-long-waits.md`: how the hive carries on after it stops: one hive per database, cut-off turns, set-aside data, landings, waits for Claude's API and pending retries.

## Spec Keeper and Review Gate

In `docs/architecture/spec-keeper-and-review-gate.md`: the blind review and the sign-off gate, Review & sign off and Send & sign off, the spec keeper's turns and verdicts, Send back and amendments.

## Git

In `docs/architecture/git.md`: what the git service does at each step, and the project rulebook.

## Time Worked and Waited

In `docs/architecture/time-worked-and-waited.md`: how long a card worked and waited for you, paused time and expected figures.

## Preview Service

In `docs/architecture/preview-service.md`: ports, running apps, the run-once command, the tester's app and the local data set aside.

## Data Model

In `docs/architecture/data-model.md`: every SQLite table and its fields.

## API

In `docs/architecture/api.md`: every REST route and the guard's exceptions.

## Frontend

In `docs/architecture/frontend.md`: the pages, project folders on Home, the skin, the card state and density, the theme, the activity line, size and time, and the last chat.

## Versioning

The version is `git describe --tags --long --always --dirty`, e.g. `v0.1.0-12-g3f9c2ab`: the last release tag, the number of commits since it, and the commit.

- **It's resolved once, at build time.** `scripts/gen-version.mjs` runs git inside the checkout and writes `packages/shared/src/version.ts` (`export const APP_VERSION = "…"`), which git ignores. An `APP_VERSION` environment variable overrides git.
- **Each package runs the script before it starts or builds:** `"predev"` and `"prebuild"` in its `package.json` call `node ../../scripts/gen-version.mjs`.
- **The running app never calls git.** Backend and frontend import `APP_VERSION` from the shared package. The backend reports it at `GET /api/health`, and the page shows it in the header, or in ☰ while the header is short of room (the update notice or the usage-limit line shows; `useHeaderCrowded`, one answer for `Header` and `HeaderMenu`, so it shows in exactly one of the two). On a phone it is always in ☰. `0.0.0-unknown` means the build step never ran.
- **A release is an annotated tag** (`git tag -a v0.2.0 -m …`), with no code change. The first one is `v0.1.0`.
- **`package.json` `version` stays plain semver** (`0.1.0`), bumped to match a release tag. The git-describe string is never written back into it.
- **If CI is ever added,** its checkout must fetch the full history and tags (`fetch-depth: 0` on GitHub Actions). A shallow clone silently loses the version.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS Modules on design tokens (CSS custom properties), in four skins (Andon, the default, Fluent calm, Swiss precision, Hyperlegible) that change token values only; `react-markdown`, `remark-gfm` and `remark-breaks` render specs, chat messages, the Sessions feed and questions; the skins' OFL fonts bundled in `public/fonts/`, Fluent calm's the system's |
| Backend | Node.js, Express, TypeScript |
| Claude | `@anthropic-ai/claude-agent-sdk` (tested with 0.3.332), on your Claude subscription login |
| Live updates | Server-Sent Events |
| Database | SQLite (`better-sqlite3`) |
| Git | `git` CLI |
| The tester's browser | `@playwright/mcp` 0.0.86, pinned, run with the hive's own Node and its `cli.js` (`--headless --isolated --output-dir`), under `strictMcpConfig` so none of your MCP servers reach a tester turn. It opens the installed Google Chrome, and nothing is downloaded at install or at run time. Only the page tools are pre-allowed, and `browser_run_code_unsafe` and `browser_file_upload` are refused for the tester (`docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md`) |
| Notifications | Web Push to a paired phone, on `node:crypto` with no package: VAPID and RFC 8291 encryption, sent only to the push services FCM, Mozilla's, Apple's and Windows' (`docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md`). `terminal-notifier` 3.x from Homebrew, not bundled: run with `execFile` and an argument array, no shell. macOS's own `afplay` plays a sound from `/System/Library/Sounds` for Settings' ▶, the same way. On Windows, the WinRT toast API through Windows PowerShell 5.1, which ships with Windows, never `pwsh` 7; run with `execFile` and no shell, as the macOS send is. ▶ plays the file Windows maps the sound event to, through `System.Media.SoundPlayer` |
| Hosting | Your Mac, bound to `127.0.0.1`; while Settings' Remote access switch is on, also to the Meshnet address, for paired phones only. The hive makes outgoing https requests only to the four push services, and a phone still reaches it only over Meshnet |

The page can start sessions that run commands on your machine, so it must never be reachable from the network, with one exception: while the Remote access switch is on, the hive also listens on this desktop's NordVPN Meshnet address, and answers there only a phone you paired (`docs/specs/2026-12-01-mobile-view-over-meshnet.md`). It never binds `0.0.0.0`, so the Wi-Fi and LAN addresses stay unreachable. The phone's page runs on https, with a certificate from the hive's own CA that the phone trusts once, and its cookie is `Secure`: a network that answers for the Meshnet address while the phone is off Meshnet can neither take the cookie nor leave a page in the hive's origin. The CA's name constraints, critical, limit it to 100.64.0.0/10, so a phone that trusts it trusts it for nothing else. Only the Trust page runs on plain http, and code on the phone's way in uses no secure-context API, no `crypto.randomUUID`, and guards every `navigator.clipboard` call.

## Risks to Check First

In `docs/architecture/risks-to-check-first.md`: the risks still open: subscription limits, copies of one app side by side, the mockup comparison, the session archive, untrusted folders, your own settings, and long waits for an answer.
