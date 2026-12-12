# Claude Hive — Architecture

## Overview

Claude Hive is a local web app. A Node backend runs on your Mac and drives every Claude session through the Claude Agent SDK, and a React page in your browser shows the board. The backend's parts split along one line: **plain code decides where things go, and Claude sessions do the work and the judging.**

- The **board engine** moves cards between lanes by fixed rules. No model routes work.
- Every Claude session, whether a lane's role or a manager, is started by the **session runner**. It runs on the Agent SDK as an ordinary Claude Code session.

In `docs/architecture/parts.md`: the diagram of the parts, what each part does, in full, and what every live event carries.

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
