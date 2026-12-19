# Test data comes once a late setup finishes

A card in Try it whose worktree's setup has failed stores its seed as `none` ("the worktree's setup didn't finish."),
through `openTryIt` or `prepareTestData`. Check's tester stores no seed for a failed setup: its round lands as
`setup-failed`. The seeder runs only while the start has no seed, so it never runs in that
start again, even after a later setup ends done. "Way out for stopped cards" hit this: its setup ended done 3 minutes
after its `none` seed, and its next 3 Check rounds ran the tester on an empty hive. This change clears a `none` seed in
`endSetup` when a setup ends done. The next tester round, or Try it at once, then asks `seederPlan` again.

## Outcome

**What you get:**

- A setup that ends done after a `none` seed gets the card its test data: the seeder runs before the next tester, or
  at once in Try it, then the app starts.
- A seed the seeder made (`ready`), left unfinished (`didnt-finish`) or is making (`running`) stays as it is.
- A setup that fails, or a Prepare it again that fails, changes no seed.

**How to verify:**

- On a card in Try it whose Test data says "None prepared: the worktree's setup didn't finish.", press Prepare it.
  When the setup ends done, the seeder runs (▶ working, its messages in Try it's chat), then the app starts.
- On a card with that `none` seed, press Prepare it. While the setup runs, Send back with a bug, so the card reaches
  Build before the setup ends. Build waits for the setup. The next Check round the reviewer passes runs the seeder
  before the tester, and the tester's message lists what the seeder made.
- On a card with test data the seeder made, press Prepare it again. The setup ends done, the app starts on the same
  data, and no seeder runs.
- On a card whose Test data says "None prepared", a Prepare it, or a Prepare it again, that fails runs no seeder. Test data keeps its
  "None prepared" line.

## The result

- **What:** A setup that ends done clears a `none` seed, so the seeder runs before the next tester or at once in Try it.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Where the clear lives** (extends). In `endSetup`'s done branch in `packages/backend/src/hive.ts`, after `setSetup`
  and before `tryItAfterSetup` and `testerAfterSetup`. Every setup end passes there: the first setup, Prepare it
  again, and the setup the limit's lift runs again. So one check covers every way a setup ends late.
- **Every `none` seed clears, whatever its reason** (extends). The seed stores only the reason's words, not its kind,
  and you chose not to add a field. `seederPlan` decides again from the new setup: it runs the seeder, or stores a
  fresh `none` with the new reason. A `none` never counted as the start's one run, so "once per start" still holds.
- **Clear means `setSeed(cardId, null)`** (reuses). The card reads as a start with no seed, the state a new start and
  Park leave. `setSeed` already tells the page through `seed.updated`.
- **Try it reuses `openTryIt`** (reuses). `tryItAfterSetup` opens Try it when it just cleared the seed, as it does for
  a card that entered Try it while its setup ran. The seeder runs, then the app; no second path starts either.
- **Check needs no change** (reuses). `startTester` already asks `seederPlan` when the round's reviewer found no bugs
  and the card has no seed. A tester waiting for the setup starts after the clear, so it is seeded too.
- **A failed setup clears nothing** (reuses). The failed branch and the branch that keeps the earlier setup don't
  touch the seed. So does a setup the restart cut off ("The hive stopped before it finished.").

## Non-goals

- Why a setup fails, or times out after 10 minutes.
- A `ready` seed made stale by a Build that changes how the app stores its data. Prepare test data again covers it.
- The tester's report when the app has no data: it still ends with Retry and Move on.
- A new stored field for why a seed is `none`.
- Any change to the Test data section on the card page.

## Design

### `endSetup`

In the done branch, after `this.setSetup(cardId, setup)`:

```ts
// A start's `none` seed was the old setup's verdict: a setup that ends done asks seederPlan again
// (docs/specs/2026-12-19-test-data-comes-once-a-late-setup-finish.md).
const cleared = setup.status === "done" && card.seed?.state === "none";
if (cleared) this.setSeed(cardId, null);
```

Then `tryItAfterSetup(cardId, { once: true, cleared })`. The clear adds no chat line. The seeder's own run, or the
next plan's "No test data:" note, says what follows.

### `tryItAfterSetup`

Today it opens Try it only when the card waited for the setup (`seederWaitsForSetup`) and has no seed. It now also
opens Try it when `cleared` is true:

```ts
if ((waited || cleared) && !card.seed) { void this.openTryIt(cardId)...; return; }
```

The call that keeps the earlier setup after a failed Prepare it again passes no `cleared`, and behaves as today.
In Try it the setup has already stopped the app (`startSetup`), so the seeder runs on free ports. `openTryIt` starts
the app after the seeder ends, or at once when `seederPlan` says no.

### What changes for each `none` reason

- **`setup-failed`:** the case this card fixes. The new setup is done, so `seederPlan` reads its data and normally
  says `run`.
- **`data-unknown`:** Prepare it again now seeds by itself in Try it. Before, it took a second press of Prepare test
  data again.
- **`no-data`, `outside`:** `seederPlan` says the same again. It stores a fresh `none` and repeats its "No test data:"
  note, once per setup that ends done.
- **`no-page`:** a fresh `none` with no note, as before.

### Paused and stopped cards

A paused card in Try it whose setup ends done goes through `openTryIt`, as a card that waited for its setup does
today. `startSeederNow` already holds the seeder's turn as the paused turn. A card whose app you stopped gets the
seeder; the app's start after it still respects `appStopped`.

### Docs

- `docs/architecture/sessions.md`, the seeder bullet: `endSetup` clears a `none` seed when a setup ends done, so the
  next tester round or `openTryIt` asks `seederPlan` again.
- `docs/CONCEPT.md`, the Test data line in Try it: a setup that ends done after "None prepared" clears it, and the
  seeder runs then. The loaded docs stay far under 140,000 characters (114,361 now).
- `docs/changelog/2026-12-19-none-seed-cleared-by-a-finished-setup.md`.

## Open questions

- **Q:** The `data-unknown` reason says "Prepare it again, then Prepare test data again." The second press is now
  needless. Reword it? **Default:** no. The Test data section is out of scope, and the second press still works.
- **Q:** Hide the repeated "No test data:" note for a `no-data` or `outside` app after each Prepare it again?
  **Default:** no. It states the new setup's verdict, in one line.

## Alternatives considered

- **Clear only a `setup-failed` seed,** matched on its reason's words. Rejected: a match on prose breaks when the words
  change, and you chose every `none` seed.
- **Ask `seederPlan` again in `startTester` for every `none` seed.** Rejected: it repeats the note on every round, and
  Try it would still need its own change.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two small edits on one path in `hive.ts`, tests in `seeder.test.ts` for the Check and
  Try it paths, and three doc files. Every decision reuses an existing path, so nothing needs Opus.
