# The developer may give parallel Opus chunks to Opus subagents

Where the plan runs two or more Opus chunks in parallel on separate files, the developer now does one and gives each
other one to a subagent on `opus`. It already did this on 12 cards, against the rule's words. No code cap on subagents
is needed: the rule that starts none on a minor or small card held on 81 of 82 cards.

## Detail
- **Measured** from `hive.db` on 2027-01-01, read-only, at the list prices in `shared/prices.ts`, over 175 cards
  with developer usage, all of them up to 2026-12-24:
  - minor: 18 cards, none with a subagent;
  - small: 64 cards, one with two subagents ("Collapsed entries on Home", 2026-12-04, hours after the rule came in
    with `0915800`);
  - medium: 53 cards, 36 with subagents, a median of 1, 6% of the developer's cost;
  - large: 21 cards, 19 with subagents, a median of 3, 20% of the cost;
  - complex: 2 cards, 6 subagents each, 28% of the cost.
- **Opus subagents:** 26 on 12 cards, $143 of the $306 all subagents cost. 24 were started with `model: "opus"`, two
  as forks. Most were parallel streams of one large card (rehearsals, fixes, photo blurs by part). Sonnet carried 137
  subagent uses, Haiku 18, Fable 3.
- **Rejected:** keeping Opus chunks in the lead. It runs them one after the other, with every chunk's files in one
  growing context. Nothing measured shows that this costs less.
- This closes the follow-up `developer-subagents-per-card.md`, surfaced by
  `2026-12-31-set-mockup-answer-and-first-turn-instructions`. The rule's start is `2026-11-26-build-lane-developer`.
- The effort follow-up now holds a cost baseline per role, from the same read. No card turn has run on a 5.6 model
  yet, so the effort sweep still waits for real cards.
- Not run: `npm test`, beyond the role tests. This is a role text and docs only.
