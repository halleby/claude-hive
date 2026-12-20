# One worktree setup at a time across the hive

Worktree setups now take turns in one queue for the whole hive. On 2026-12-16 nine setups ran their own `npm ci` at
once and all nine ran past their 10 minutes. A card in Build, Check or Try it gets its setup first. A waiting setup
notes its place in the card's chat, and Try it's line reads "Waits its turn · 1st". The queue waits for the restart's
gate and the plan's limit, and Prepare it again is refused while the limit holds.

Pacing comes back for setups only: `2026-11-28-no-lane-limits` removed all pacing, and no lane or other turn gets a
limit here. Spec: `docs/specs/2026-12-18-worktree-setups-take-turns.md`.

## Detail
- Rejected a queue per project: the nine setups came from two projects, and `npm ci` competes for the whole machine.
  Rejected a new setup status `queued`: 31 places read `setup.status`, so a waiting setup reads as `running`.
- The 10 minutes start with the setup's run (`runSetup`), not its turn, so a hang in `git` before the session can't
  hold the queue. A test limit of 50 ms now also covers those git steps: tests that need a short limit for a turn set
  it through a getter once the setup's run has started, or use git doubles that return at once.
- `previousSetup` (the setup that worked before Prepare it again) and the failed run-once's lines live in memory only.
  A re-run that waits across a restart and then fails loses the earlier setup.
- The first start after this lands may resume several cut-off setups at once. They all hold the slot, and the pump
  starts nothing until every one has ended.
- A setup's retry under the restart's gate no longer becomes a held background row: it joins the queue, which waits
  for the gate. A setup that starts while the gate is already up still becomes a held row, and holds the slot.
- Eight existing tests changed, with the person's yes: `tryit.test.ts` "gives two cards whose setups join together
  different blocks of ports" (ends the first setup before the second starts) and "stops a setup that runs past its time
  limit" (the limit may fall before the turn); `restart.test.ts`'s two gate tests (a ticket and no held setup row);
  `usageLimit.test.ts`'s `heldInRefine` helper (the setup waits under the hold, five tests); `seeder.test.ts` "stops a
  seeder that runs longer than the setup's limit" (sets 50 ms once the setup is done).
- A held setup turn that can't start after the gate comes down, or whose session is gone, ends its setup: on main the
  same failure blocked only that card's setup, and here it would have held the slot for every card.
- The join note ("… waits its turn, 3rd in the queue …") is an aside, an eighth beside the seven that
  `2026-12-18-hive-asides-after-an-error-line` lists. Before the queue a setup's start wrote no note, so a plain note
  after Retry all or Prepare it again would have hidden a stopped card's Retry.
- Not checked by hand: nine real setups queued on a busy machine. The tests use the fake runner and real git.
- Check round 1's tester couldn't open this card's own hive: its start command (the page's `tsc --noEmit`, `vite build`,
  then the backend) took 121.6 s at 100% CPU, past the preview's 2-minute wait. The backend alone came up in 25 s.
