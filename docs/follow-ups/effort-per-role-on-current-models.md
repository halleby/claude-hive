# Measure each role's effort on the model it runs on

The `effort:` in each role file sets how hard its sessions think, and nobody has measured any level here. The levels
came over from earlier models: the developer, planner, spec writer and project chat run at `xhigh`. On Opus 5.6 and
Sonnet 5.6 a level doesn't mean what it did on 5.5, and both start at `medium`; Fable 5.2 starts at `high`. A sweep
compares cost per finished card at two levels, starting with the developer and the spec writer. One small card cost about
$14 at list prices, so sweep only the roles that run most.

The baseline, read from `hive.db` on 2027-01-01, at list prices (`shared/prices.ts`): every card turn up to the last,
on 2026-12-27, ran on Opus 5.5, Sonnet 5.5 or Fable 5.2, so no turn has run at these levels on a 5.6 model yet. A
landed card cost $31 at the median (173 cards). By role, the median per card it ran on: developer $10.22 (subagents
included), spec writer $5.54, spec reviewer $5.13, planner $3.13, reviewer $2.98, product owner $1.54. The developer and
the spec writer, both at `xhigh`, are 55% of the total, so sweep those first.

The sweep can't start on 5.6 yet. A throwaway small card on 2027-01-01 ran every lane but Try it, and its transcripts
show `claude-opus-5-5` for the Opus roles and `claude-sonnet-5-5` for setup. The Agent SDK pinned in
`packages/backend/package.json` (0.3.332) still resolves the `opus` and `sonnet` aliases to 5.5, while Claude Code
2.1.358, which matches SDK 0.3.358, gives 5.6. Its transcripts also record each turn's effort, and every role ran at its
role file's level: setup `low`; product owner, designer, spec reviewer and reviewer `high`; spec writer, planner and
developer `xhigh`. The card cost $6.79 at list prices, the spec reviewer on Fable 5.2 the most ($1.71).

Surfaced by `2026-12-31-set-mockup-answer-and-first-turn-instructions`.
