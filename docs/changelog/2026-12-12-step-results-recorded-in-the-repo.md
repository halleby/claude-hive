# Step results are recorded in the repo

Each done step now adds one line to the card's file, under `## Steps run`: the time, the step, its link and what the
verifier found. The hive writes it, never a Claude session. A step that runs after the landing adds its own commit
on main. A card stays in Ship until every line is in.

## Detail
- **Where the file is:** the spec's `- **Recorded in:** <path>` bullet in `## The result`, read by `resultOf()` into
  `CardResult.recordedIn`. Sign-off refuses a path that isn't one `.md` file in the repo. The spec writer adds it only
  when the card has a step that waits for the yes or runs after the landing, and the repo keeps one changelog file
  per change. The developer writes that entry in Build.
- **A failed line:** an error line with Retry (`RECORD_LINE`). The step run stays done. Land on main writes every
  owed or failed line on the branch before its squash. A restart writes each line still `owed`; a `failed` one waits
  for Retry. A step's line that goes in also writes each line still `failed`, in the spec's order, and the first
  that fails again is a new error line with Retry. Without that, the later step's note buried the Retry, and a
  landed card with nothing owed sat in Ship with no button (Check round 1).
- **The link loses its user part too.** `recordLine` drops `user:token@` from an address, beside the query string and
  fragment the spec names: an automated security review flagged credentials in a link's user part. A link that
  isn't an address stays as the run said it.
- **No double line.** A line already in the file (on HEAD for the branch, on the base for main) sets the record done
  with no commit.
- **`laneActions` has a `landed` input.** A landed card held in Ship with no step owed (only a line owed) would
  offer Land on main again. It now offers only Retry and Pause.
- **Home's Ship entry of a landed card offers Retry.** Home left Retry out in Ship because Retry lands again. A landed
  card's Retry lands nothing: it writes the failed lines.
- **The `runStep` test helper changed, with your approval.** It waits until the run's record isn't owed and the card
  isn't working. No assertion changed.
- **Rejected: the step runner writes and commits the line.** It breaks "Change nothing in the repo", and a model may
  reword or skip it.
- **Rejected: keep the line on the card and write it at the landing.** A step after the landing still needs its own
  commit, and the branch would not hold the line in Try it.
- **Rejected: strip `## Steps run` from the spec hash in `readSpec`.** A strip that gives back the exact old bytes
  is fragile with `\r\n` files.
- **Rejected: a note only, or a startup repair.** A note is easy to miss. You chose an error line with Retry.
- **Rejected: share `Rulebooks.save`'s loop in a helper.** It changes a working, tested path. Left for a later card.
- **Not verified:** no live run with real Claude sessions, no push to a real remote such as GitHub with its auth or
  branch protection, and nobody looked at the page in a browser.
