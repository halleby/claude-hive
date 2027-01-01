# No role runs at xhigh: the developer, planner, spec writer and project chat run at high

The four roles that ran at `xhigh` now run at `high`, on Opus 5.6. The person judged `xhigh` too much for the cost,
in place of the sweep that would have measured two levels. This revisits the levels of `2026-12-31-effort-per-role`.

## Detail
- **The sweep is dropped,** and its follow-up, `effort-per-role-on-current-models.md`, with it. It would have compared
  cost per finished card at two levels, starting with the developer and the spec writer.
- **The baseline it had,** read from `hive.db` on 2027-01-01, at list prices, for a later comparison: every card turn
  up to 2026-12-27 ran on Opus 5.5, Sonnet 5.5 or Fable 5.2. A landed card cost $31 at the median (173 cards). By
  role, the median per card it ran on: developer $10.22 (subagents included), spec writer $5.54, spec reviewer $5.13,
  planner $3.13, reviewer $2.98, product owner $1.54. The developer and the spec writer, both at `xhigh`, were 55% of
  the total.
- **The developer's subagents keep their table,** by the person's choice: `high` on a medium card, `xhigh` on a large
  or complex one (`roles/developer.md`, from `2027-01-01-agent-sdk-0-3-358`). So on a large card a subagent can run
  above its lead.
- **The spec keeper** rides in the spec writer's session and keeps its own level, `high`, as before.
- Each turn reads its role file as it starts (`deps.role()` in `hive.ts`), so a card's next developer or spec writer
  turn runs at `high`, in a resumed session too. A turn that runs now keeps `xhigh`.
