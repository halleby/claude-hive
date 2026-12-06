# Hands-off roles wait for their background work before the report

Every role with a report is now told, in `roles/shared/hands-off.md`, that nothing wakes it once it stops. It must
never use `run_in_background`, must give a long command such as a full test run a `timeout` up to 600000 ms, and must
wait for every subagent and command it started before its report. A turn that ended to wait for background work got
asked for its report at once, and ended with no report or a forced `blocked`.

## Detail

- **Evidence, 1 to 6 December:** on `e3c84ff2` two developer turns ended with no report while their subagents ran.
  One reviewer turn ended with no report, and the next reported `blocked`: "the hive asked for the report before the
  review was done". On `fce2cd2a` the developer reported `blocked` while a background Fable review still ran.
- **Instructions only, for now:** a session can still ignore the rule. The hard switch,
  `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` in a hands-off turn's environment, exists in the bundled Claude Code. It is
  left to the hive idea "Hands-off turns wait for their background work" (`85a48d33`). It needs a test first: a
  foreground command stops at 600000 ms, and the full suite can run longer under load.
- **Not in `ARCHITECTURE.md` yet:** its Roles section lists what the shared files tell every role. The line for this
  rule goes in with the switch, in the same card, beside "The environment".
- **Not verified in a live turn:** no hands-off turn has run with the rule yet. `roles.test.ts` checks only that the
  file still loads for every role it names.
