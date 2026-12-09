# Steps outside the repo: a card is done when its result reaches you

Every brief and spec now names the card's result: what it delivers, where it goes, and each step outside the repo.
A step that waits for your yes stops the card, not a session: Build prepares the output and ends, and your press of
Run the step in Try it runs it. A read-only verifier then reads the result back. A card that lands with a step still
owed stays in Ship, on Home, until the step is done or you mark it done.

## Detail
- **Where it lives:** the spec's `## The result` section, in the form `roles/spec-writer.md` gives, parsed by
  `resultOf()` into `Card.result`; per-step runs are in `Card.stepRuns`, keyed by the step's one-line name. The parse
  fails closed: a step with no flag line it knows waits for your yes. The section needs a `Read back:` line for each
  step; a step without one doesn't parse. Sign-off refuses a missing or unreadable section.
- **As built, not as the spec words it:** `CardSummary` carries `owed` and `onMain`, not `landed`, since
  `CardDetail.landed` already names where the card landed. The result route serves files relative to the worktree and
  refuses dotfiles.
- **Rejected: the developer declares the owed steps in its report.** You sign off which steps wait for a yes, so the
  spec owns the list.
- **Rejected: a `set_result` hive tool for the spec writer.** It would be a second copy of the spec's words, which the
  keeper and the amender would have to keep in step.
- **Rejected: the verifier reads back every step, the ones Build ran too.** The reviewer reads those back in Check, and
  a verifier turn on every round would add a turn each time.
- **Rejected: a new session for Run the step.** The developer's session knows how it made the output.
- **Rejected: Mark it done as the only way out after the landing.** Run the step also works in Ship.
- **Open questions, as built:** a done step whose prepared file changes in a later Build visit waits for your yes
  again (`rebaseRuns`). A `build` step with no prepared file keeps its run through later Build visits, unless the
  developer reports it ran again: any code fix changes the branch's tree, so the tree can't say whether its output
  changed, and dropping the run sent every such card back to Build (the spec keeper's fix after Check round 1).
- **Didn't run and Read-back failed:** a run with no `ran` failed before its read-back, and Try it says "Didn't run".
  Run the step clears an earlier run's words, so the two can't mix. A run left `running` or `reading` with no turn after
  a restart fails, or gets a new verifier, in the startup sweep. The verifier's `found` does not move the card on by itself: you Accept after you look at the
  link. A card with a yes step may leave out Try it, and Ship then offers Run the step.
- **Known gaps:** History doesn't show the `step` events yet. A spec change that drops a yes during a blocked build is
  asked in Check, not in Build. Cards signed off before this change behave as before until their next sign-off, which
  needs the section.
- **Not verified here:** the docs describe the code as read. No live run of a publish step was made for this entry.
