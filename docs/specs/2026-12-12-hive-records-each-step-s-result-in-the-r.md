# Hive records each step's result in the repo

A step outside the repo runs under "Change nothing in the repo", so what it made (a version, an id, an address) never
reaches the repo. In elicitor, the review-page publishes of 11 December (`1796997404-bb86`, `1797016420-6c64`) reached
the changelog only by hand a day later. With this change, the hive's own code writes one fixed line into the repo when
a step is done: after the verifier reports `found`, or after Mark it done. Before the landing, the line is a commit on
the card's branch and lands with the card. After the landing, it is one more commit on main, pushed the way the
rulebook's Save pushes. No model writes the line: the hive's code fixes its form. The link and the verifier's words
inside it come from the sessions, so the prompts keep secrets out of them, and the code drops a link's query string.

## Outcome

**What you get:**

- A step that the verifier finds, or that you mark done, adds one line to the repo: the time in UTC, the step's name,
  its link, and the verifier's first line (or "Marked done by you. No read-back ran.").
- Before the landing, the line is on the card's branch and lands in the card's one commit. After the landing, it is one
  more commit on main, with the card's `Hive-Card:` trailer, pushed to origin.
- The spec picks the file with `**Recorded in:**` in `## The result`. Without it, the line goes at the end of the spec.
- A commit or push that fails is an error line with Retry. The step stays done, and a landed card stays in Ship until
  the line is in.

**How to verify:**

- On a throwaway repo, run a card whose spec has a yes step and `Recorded in: docs/changelog/x.md`. Press Run the step,
  with a verifier that reports `found`. The card's branch has one new commit that adds a `## Steps run` line to that
  file. Land on main: the line is on main, inside the card's one commit.
- Do the same with no `Recorded in:` line. The line is at the end of the spec, under `## Steps run`.
- Land a card with two after steps, then press Run the step twice. Origin's main has two more commits, each with the
  card's `Hive-Card:` trailer. The second line follows the first under `## Steps run`, and the first is unchanged.
- Make origin refuse the push. The card's chat has an error line with Retry, the step still reads done, and the card
  stays in Ship. Let origin take the push, and press Retry: the line is on main, and the card moves to Done.

## The result

- **What:** The step flow in `packages/backend/src/hive.ts`, the git service, the result parser and four role prompts.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The hive's code writes the line** (new). `Hive.recordStep` runs after the verifier's `found` and after Mark it
  done. No session writes it, so the step runner keeps "Change nothing in the repo", and no model can reword or skip
  the line. Only the form is fixed: the link and the verifier's first line are session text. A push to main can't be
  taken back, so `recordLine` drops a link's query string and fragment, and `roles/verifier.md` and
  `roles/step-runner.md` forbid a key, token or signed address in `link` and the first line.
- **`Recorded in:` in `## The result`** (extends). `resultOf()` reads an optional fourth bullet into
  `CardResult.recordedIn`. `Card.result` is JSON, so a card signed off before this change reads as "no file named" and
  records in its spec. No migration.
- **One section, append-only** (new). The hive writes under `## Steps run`, one bullet per done run, and never edits a
  line it wrote. It makes the section, and the file, when they aren't there.
- **Before the landing: a checkpoint on the card's branch** (reuses). `commitFile` on the worktree, with `--no-verify`
  as `commitAll`'s checkpoints have. It runs inside `handOff`, so Land on main and the next press wait for it.
- **After the landing: the rulebook Save's path** (reuses). Fetch, read the file on the base, `commitFileOnBase`,
  `pushMain` or `moveLocalMain`, three tries. A new `recordOnMain` in `git/record.ts` calls these primitives.
  `Rulebooks.save` stays as it is.
- **One more commit on main after the landing** (diverges). Ship's rule is one commit per card. A step that runs after
  the landing can't fit in that commit, so it gets its own, with the card's `Spec:` and `Hive-Card:` trailers. Your
  press of Run the step, or Mark it done, is the yes for the push.
- **A failed record is an error line with Retry** (new). The run stays done: the result exists outside the repo
  whatever git says. `StepRun.record` holds the line and its state, so Retry and a restart write the same line again.
  A landed card stays in Ship until every line is in. Land on main records a line still owed before its squash.
- **The review gate needs no change** (reuses). The hive writes a line only in Try it and Ship. Every way back to Spec
  (`backToSpec`, `backToSpecFromPause`, `amend`) clears `reviewedSpecHash`, so no live review can go stale.

## Goals

- Every step that runs outside the repo leaves a line in the repo that names what it made and where.
- The line comes from the hive's code, in one fixed form, so a grep of the changelog finds it.
- The person's press stays the only yes: no new question, no new button.

## Non-goals

- Steps that run in Build, which the reviewer reads back in Check. The developer may change the repo there.
- A line for a read-back that fails or is blocked.
- Lines for steps that ran before this change.
- Any change to the step runner's "Change nothing in the repo" rule.
- Showing the line on the card page. The note in the lane's chat says where it went.

## Design

### The line

`packages/backend/src/spec/record.ts` holds the text functions, with no git in them:

```
- 2026-12-11 14:03 UTC · Publish the draft to the review page · https://claude.ai/artifact/Qm3x7Rk2vB · Verifier: The page's version is 1797016420-6c64.
```

- `recordLine({ at, step, link, said })` builds it. `at` is the run's `at` when it became done, in UTC, to the minute.
  `link` is the run's link without its query string (`?…`) and fragment (`#…`), or `no link`. `said` is `Verifier: ` plus `run.found[0]`, or `Verifier: found.` when
  `found` is empty (`parseVerifyReport` accepts `found: true` with no lines). Mark it done gives `Marked done by you.
  No read-back ran.` Each part is one line: the function collapses line breaks and runs of spaces.
- `withRecordLine(text, line, title)` returns the file with the line added:
  - No file: `# <card title>`, a blank line, `## Steps run`, a blank line, the line.
  - A file with a `## Steps run` heading: the line after the section's last non-blank line. The section ends at the next
    `#` or `##` heading, or at the end of the file.
  - Any other file: a blank line, `## Steps run`, a blank line and the line, at the end.
  - The line takes the file's own line ending: `\r\n` when the file has one, else `\n`.

The hive records a line when a run becomes done through the verifier's `found` or through Mark it done, whatever the
step's flag. A step the reviewer read back in Check (`readBy: reviewer`) gets no line. A run again of the same step
makes a new done run, so a second line follows the first.

### Where it goes

`resultOf()` in `packages/shared/src/result.ts` takes a fourth top-level bullet, `- **Recorded in:** <path>`, in any
order with the other three. `FIELD` gains `recorded in`. The path may be in backticks. It reads when it is one path
in the repo that ends in `.md`, with no space, no `..`, no part that starts with a dot, no drive or leading `/`, and no
address. Anything else is an error, so sign-off refuses it: "**Recorded in:** must be one `.md` file in the repo, such
as `docs/changelog/2026-12-12-review-page.md`." A spec without the bullet parses as before.

`CardResult` gains `recordedIn?: string`. `Hive.recordStep` writes to `card.result.recordedIn ?? card.specPath`.

### Before the landing: the card's branch

`recordOnBranch(worktree, path, line, title, message)` in `packages/backend/src/git/record.ts`:

1. Refuse when `path` has uncommitted changes in the worktree: the hive never overwrites your edits.
2. Read the working file, or null when it isn't there. Write `withRecordLine()`'s text.
3. Commit that one path with `commitFile`, which gains a `noVerify` option.
4. When the commit fails, put the file back as HEAD has it, or remove a file the hive made. Then throw.

Message: `Record the step “<name>”`. The hive reads `HEAD^{tree}`, and the recorded file's blob, before and after the
commit. Each done run whose `base` was one of the old values moves to the new value. So the record alone never makes
`rebaseRuns` take a step's run away in a later Build visit.

### After the landing: one more commit on main

`recordOnMain(root, path, line, title, message)` in the same file follows `Rulebooks.saveIn`:

- Without origin, a main checkout with uncommitted changes refuses, as Save's `DIRTY_NO_REMOTE` does.
- Up to three tries: `mainBase`, then `blobAt` and `readBlob` on the base (null when the file isn't there), then
  `commitFileOnBase` with `withRecordLine()`'s text. With origin, `pushMain`: `moved` tries again, `failed` throws.
  Without origin, a main that moved since the base tries again, else `moveLocalMain`.
- With origin, `moveLocalMain` then brings your checkout's main up when it's safe. Its reason, when it isn't, goes in
  the note.

Message: `Record the step “<name>”`, a blank line, the line, a blank line, then `Spec: <specPath>` and
`Hive-Card: <card id>`, as Ship's trailers are written. `commit-tree` runs no hooks.

It takes no landing lock, as Save doesn't: a non-forced push, or a move of main from a known old value, refuses a main
that moved. The card's kept worktree isn't touched.

### The step flow

In `packages/backend/src/hive.ts`:

- The write that sets a run done through the verifier or Mark it done also sets its `record` to `owed`, with the path
  and the line. A run read back by the reviewer gets no `record`, and neither do runs from before this change.
- `onVerifierEnded`, on `found`: `setRuns` sets the run done as now. Then `void this.handOff(cardId, …)` runs
  `recordStep`, then `afterStepDone`. `handingOff` is set in the same tick, so `refuseStepPress` and `settle` wait for
  the record.
- `land()`, `accept()`, `sendBack()`, `backToBuild()` and `backToSpec()` don't check `handingOff` today. Each refuses
  while `handingOff` holds the card, with "Wait for the running turn to finish." So a landing can't start mid-record,
  and the squash can't miss the line.
- `markDone`: `setRuns` and its note as now. Then `await this.handOff(cardId, …)` runs `recordStep`, then `finishOwed`
  on a landed card.
- `recordStep(cardId, step)` picks `recordOnMain` when `card.landed !== null`, else `recordOnBranch`. `handOff` counts
  as work in flight, so the hive's own restart waits for it.
- Notes, in the card's lane:
  - `Recorded “<name>” in <path>.`
  - `Recorded “<name>” in <path> on main as <short commit>.`, plus `Your checkout's main wasn't moved: <reason>` when
    `moveLocalMain` says so.

### A record that fails

`StepRun` gains `record?: { state: "owed" | "done" | "failed"; path: string; line: string; commit: string | null;
reason: string | null }`. `recordStep` sets it `done` with the commit, or `failed` with git's reason. The run's own
`state` stays `done` either way.

- **The error line:** `The hive couldn't record “<name>” in <path>: <reason>`, with Retry, in Try it or Ship. It
  starts with a fixed `RECORD_LINE`, as the verifier's line starts with `VERIFIER_LINE`. Retry on it runs `recordStep`
  again for each run whose `record` is `failed`, in the spec's order, with the stored line.
- **A landed card stays in Ship** while a run's `record` isn't `done`. `finishOwed` checks it beside `owedCount`. The
  card is stopped, so it shows on Home with See why. The causes are the ones that stop a landing (no fetch, a refused
  push, a dirty main checkout without origin). You fix the cause and press Retry, as with Ship's own Retry.
- **Land on main records first.** Before its squash, the landing runs `recordOnBranch` for each run whose `record` is
  `owed` or `failed`. A failure stops the landing with the error line and Retry, so the squash never misses a line.
- **A restart records a cut-off line.** The startup sweep runs `recordStep` for each run whose `record` is `owed` and
  whose card has no hand-off running.
- **No double line.** Before it commits, `recordStep` looks for its exact line in the file: on HEAD for the branch, on
  the base for main. When the line is there, the record is `done` with no new commit.

### Role prompts

- `roles/verifier.md`: the first line of `lines` names the version, id or address it read back, such as "The page's
  version is 1797016420-6c64." Neither `link` nor the first line holds a key, token or signed address: the hive
  writes both into the repo and pushes them.
- `roles/step-runner.md`: a prepared step that asks for a write into the repo, such as "Write the new version here":
  skip that part, and give the version in `ran` and `link`. The hive records it. `link` holds no key, token or signed
  address.
- `roles/developer.md`: a prepared step names only what runs outside the repo. It never ends with a write into the
  repo. When `## The result` names a file in `Recorded in:`, write the card's changelog entry at that path. Leave a
  `## Steps run` section as it is: the hive writes it.
- `roles/spec-writer.md`: when the card has a step that waits for the yes or runs after the landing, and the repo keeps
  one changelog file per change, add `- **Recorded in:**` with the card's own entry as the result's last bullet.
  Otherwise leave it out. Leave a `## Steps run` section as it is: the hive writes it. The template gains the line.

### Docs

- `docs/CONCEPT.md`: Try it's result bullet and Ship's step-still-owed bullet say where the line goes. Ship's "one
  commit per card" names the one exception.
- `PRODUCT.md`: the result line gains one clause, in the same change.
- `docs/architecture/git.md`: a row "A step is done" in the table. `sessions.md`: the step turn paragraph names the
  record. `data-model.md`: `result` gains `recordedIn`, and `stepRuns` gains `record`. `card-moves.md`: a landed card
  goes to Done only once every line is in.
- `docs/changelog/2026-12-12-step-results-recorded-in-the-repo.md`.

## Open questions

- **Q:** Should Try it's step row show "Recorded in …"? **Default:** no. The note says it, and the brief asks for no
  page change.
- **Q:** Should the branch commit run the repo's hooks? **Default:** no (`--no-verify`). A hook must not lose the line,
  and the branch commit never lands as it is.

## Alternatives considered

- **The step runner writes and commits the line.** It breaks "Change nothing in the repo", and a model may reword or
  skip it. Rejected in Refine.
- **Keep the line on the card and write it at the landing.** A step after the landing would still need its own commit,
  and the branch would not hold the line in Try it. Rejected.
- **Strip `## Steps run` from the spec hash in `readSpec`.** A strip that gives back the exact old bytes is fragile with
  `\r\n` files and files with no last line ending. No review hash is live while a step runs. Rejected.
- **A failed record as a note only, with the line to add by hand** (the brief's first wording). A two-line note is easy
  to miss, and a landed card left Home for Done. You chose an error line with Retry.
- **A note, and the hive records a missing line by itself at startup and at the card's next step.** You chose Retry,
  so a failure stays in view until it's fixed.
- **Move `Rulebooks.save`'s loop into a shared helper.** Cleaner, but it changes a working, tested Save path on a card
  about steps. Left for a later card.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead builds the core: `shared/src/result.ts`, `backend/src/spec/record.ts`,
  `backend/src/git/record.ts`, `commitFile`'s option, the wiring in `hive.ts`, and their tests on throwaway repos with
  the fake runner. In parallel, one subagent writes the four role prompts and every doc in Docs, from this spec.
- **Opus 5.5 lead, Sonnet 5.5 for the prompts and docs.** The core interprets the `(new)` and `(diverges)` decisions.
  The prompt and doc wording is settled here.
