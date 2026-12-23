# A stop the session never answers can't end the hive

`SdkRunner`'s `interrupt()` no longer rejects: when the session closes before it answers a stop, the runner logs
`Stopping session <id> got no answer: …` and resolves. Before, that rejection ended the hive with every running card,
since four callers in `hive.ts` (a setup's and the seeder's time limit, the committer's stop) don't catch it. Any other
stray rejection is logged with its stack, then ends the hive with code 1. Ported from Martin's `a73f503`.

## Detail
- **Differs from Martin's:** his hive keeps running after a stray rejection. Here it exits, as the person's own rule
  for Node entry points says. `process.exit` runs the `exit` handler, so the apps stop and the database claim goes.
  A flow that threw is left half done, and the next start recovers its card, where a hive that keeps running would show
  it ▶ working with no turn.
- **Rejected a `.catch` at each caller:** the guarantee would live in nine places and miss the next one. The `.catch`es
  some callers have can no longer fire, and stay.
- **Known gap:** a timed-out turn whose session ignores the stop still runs until it ends by itself.
