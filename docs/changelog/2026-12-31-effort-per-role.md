# Each role sets its own effort

A role file can set `effort:`, beside its model, and every role file now does. So a commit message no longer thinks
as hard as a plan. Role prompts shows it as a chip. A turn that rides in another role's session, such as the spec
keeper's, runs at its own role's effort.

## Detail
- Ported from Martin's `66caa4ae` and `3e5581de`.
- **Levels.** xhigh: planner, developer, spec writer, project chat. High: product owner, designer, reviewer, spec reviewer,
  spec keeper, spec amender. Medium: tester, the two drafts, feedback reader. Low: committer, setup, seeder. Those are
  Martin's. Medium for the step runner, verifier, ranker and spec summarizer is ours, since his hive has no such roles or no
  level for them. Nobody measured any of them here.
- Before this, a session ran at the `effortLevel` of your own Claude Code settings, since sessions load them.
- A turn at another effort than the session's last one can miss the prompt cache, so a keeper turn may cost more input
  than before.
- Not covered: the developer's subagents take no effort from the role file. An organization's `maxEffortLevel`,
  `CLAUDE_CODE_EFFORT_LEVEL` or the model can lower the level, and the hive doesn't show it.
- A rider's file that can't be read sets no effort instead of failing: its text is read, and refused, where the turn
  starts.
