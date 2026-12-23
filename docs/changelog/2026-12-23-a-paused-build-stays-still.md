# A paused card in Build stays still when its setup ends

When Build waited for the worktree's setup and you paused the card, the setup's end still merged main into the branch
and held a developer turn. Now nothing happens until you press Resume, which brings in main and starts the developer.

## Detail

- `CardPause.developerStarts` records that Resume has to start the developer. No turn is held any more.
- Three tests in `pause.test.ts` pinned the held turn, and now pin the still card: the setup's end while paused, Resume
  after a paused sign-off, and Back to Spec from Build.
