# The roles doc says a compacted session gets the changed role files

`docs/architecture/roles.md` said a changed role file reaches only new sessions. A compacted session renders its
system prompt again, so it gets the changed files too. The doc now says so.

## Detail
- **Where it comes from.** The Agent SDK's types for `systemPrompt`, and the probe in
  `2026-12-31-set-mockup-answer-and-first-turn-instructions`, which found the record kept on resume.
- **Not in the doc.** The SDK says recording is still rolling out per account. That entry keeps the caveat.
