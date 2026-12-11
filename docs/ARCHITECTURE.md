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

In `docs/architecture/roles.md`: every role as a table, its lane, model and what it may change, what a role gets beyond its file, the tester's browser, and how a session's instructions are put together.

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

In `docs/architecture/versioning.md`: how the version is resolved at build time, shown in the page, and released with an annotated tag.

## Tech Stack

In `docs/architecture/tech-stack.md`: the technology of each layer, and why the page must never be reachable from the network, apart from a paired phone over Meshnet.

## Risks to Check First

In `docs/architecture/risks-to-check-first.md`: the risks still open: subscription limits, copies of one app side by side, the mockup comparison, the session archive, untrusted folders, your own settings, and long waits for an answer.
