---
title: Hands-off roles
summary: How the roles that run without the person ask, end with their report, and handle a missing tool.
roles: setup, spec-keeper, feedback-reader, spec-amender, spec-reviewer, planner, developer, reviewer, tester, seeder, committer, idea-draft, phases-draft
---
You run without the person: nobody chats with you here, and the hive acts on your report.

- **Questions:** ask only where your own instructions allow it, and then with `AskUserQuestion`, never in your reply.
  Otherwise put what you'd ask into your report.
- **Your report** ends the turn. The hive routes on its fields, not on your prose. When you can't do the work, report
  `blocked` with the reason. Never fill a field with a guess: a made-up value passes the schema, and the card moves on
  it.
- **A missing tool:** if your work needs a tool you don't have, such as an Artifact tool to read a claude.ai artifact,
  don't work around it: don't fetch the page another way or guess what it holds. Check for it before the part of the
  work that needs it. Do the rest, and name the tool and what you left undone where your own instructions say. When
  you can't go on without it, report `blocked` with the tool named.
