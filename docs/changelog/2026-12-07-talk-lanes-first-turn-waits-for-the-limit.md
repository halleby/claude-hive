# A talk lane's first turn waits for the limit

An idea started while the plan's limit holds waits in Refine. Its product owner's first turn starts by itself when the
limit lifts. Mockup's and Spec's first turns, and Back to Spec's revision turn, wait the same way. Good in Refine needs
a brief: the card page and Home grey it, and the server refuses it, until one exists.
Built from `docs/specs/2026-12-07-ideas-started-at-the-limit-wait-for-it.md`. It revisits
`docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md`, whose default said the spec writer's first draft doesn't
wait. It builds on `docs/specs/2026-12-05-martin-s-seven-independent-upstream-chan.md` for the setup's retry on lift.

## Detail
- Rejected: an `opening: true` turn option. The carry-on and the end handler would need it stored. The turn's `origin` already says it.
- Rejected: waiting while the lane's work is missing (no brief, mockup or spec text). It would also hold back your own replies before the brief exists.
- Rejected: holding the worktree's setup back while the limit holds. Set up again and Prepare it again would stop Try it's app, and five new paths would be needed.
- Rejected: storing the origin on the limit wait and on `paused.turn`. The wait ends with its turn, so a Retry after Stop started Back to Spec's turn as yours. `sessions.last_origin` outlives the wait.
- Known gap: a reply after Stop joins the stored message only while the session has no turn row. Back to Spec's revision session already has turn rows, so a reply after Stop there replaces Back to Spec's reason instead of joining it.
- Good is now refused while the card waits for Claude's API, as the other moves are.
- A passing API failure in these turns is tried again after 30 s, 2 min and 5 min, as for hands-off turns.
- Browser check: a scratch hive with a standing 5-hour hold showed a started idea in Refine, ▶ working and off Home, with "Waiting for the limit · resets …" and only Stop and Pause; after Stop, "The product owner was stopped." with Retry, and both Goods greyed with the brief reason on the card page and on Home. Not checked in a browser: the lift (Retry all would start a real session), a setup that hits a real limit, the reply after Stop, and Mockup, Spec and Back to Spec. The backend tests cover those.
