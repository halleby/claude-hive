# Landing test limit beside suites

Ship stops a landing's test run after `LANDING_TEST_LIMIT_MS`, 1200 s, in `packages/backend/src/hive.ts`. Beside two
other cards' full suites, root `npm test` passes on the owner's Windows PC but takes 1733–1767 s, so the landing fails
on time and gets no second run. This card raises the constant to `60 * 60_000` (3600 s), about 2× the worst loaded
run, and changes nothing else in the code.

## Outcome

**What you get:**

- Ship lets a landing's test run go on for 60 minutes, per run, before it stops it.
- A run past the limit stops with "It ran longer than 60 minutes."
- The constant's comment, a changelog entry and `docs/CLAUDE_TODO.md` give the reason and the measured times.

**How to verify:**

- Run `npm test` and `npm run typecheck` at the repo root: both pass.
- Read `packages/backend/src/hive.ts`: `LANDING_TEST_LIMIT_MS` is `60 * 60_000`, and its comment cites
  `2026-12-19-backend-tests-beside-two-suites`, with no "8 to 10 minutes".
- Read `docs/CLAUDE_TODO.md`: the item on Ship's 20-minute limit is gone. An item for the rulebook test and the
  Constrained Language Mode test stays. A new item says that a landing's test run has no Stop.
- After the hive restarts on the new main, land a card while two other worktrees run root `npm test`: the test step
  passes, and the card lands.

## The result

- **What:** The app: Ship's test step lets a loaded root `npm test` finish, with a 60-minute limit.
- **Goes to:** The app (`packages/backend/src/hive.ts`)
- **Steps outside the repo:** none.

## Key decisions

- **Raise the limit, don't cut test time** (reuses). Only the constant's value and its comment change. `runToEnd`
  in `preview/apps.ts`, the second-run rule and the call sites at `hive.ts:6992` and `hive.ts:7001` stay as they are.
- **60 minutes, 2× the worst loaded run** (extends). The worst proof run took 1767 s. The 2026-12-19 card set test
  limits the same way: the worst loaded time, doubled.
- **The time-out line follows by itself** (reuses). `tooLong` in `runToEnd` rounds `timeoutMs / 60_000`, so the line
  reads "It ran longer than 60 minutes." with no string change.
- **A constant, with no seam** (reuses). `LANDING_TEST_LIMIT_MS` stays a hardcoded constant in `hive.ts`. It gets no
  `deps` override like `setupLimitMs`, and no per-project setting: no test or project needs one.
- **A landing holds the hive longer** (extends). While a landing's tests run, the card has no Stop: `rule("stop")`
  in `packages/shared/src/laneActions.ts` needs a running turn, and `Hive.stop` never ends a `runToEnd` run. Pause is
  greyed. Delete card, Back to Build and Back to Try it answer 409. Restart and update waits for the landing, with
  Restart greyed (`LANDING_ONLY` in `restart/controller.ts`), and its gate starts no new turn in any project. The
  project's Land on main queue waits too. The limit is one constant for every project.
  - A hung test command now holds all of this for 60 minutes, not 20, and the landing then stops. Only ending the
    hive's process gets out sooner.
  - A first run that exits failing gets a second, so a squash's tests can take 2 h. When origin's main moves, the
    landing squashes and tests again, up to 3 squashes.
  - That is accepted, by the person's answer to the blind review. Today a slow landing that would pass fails on time
    after 20 minutes. A new `docs/CLAUDE_TODO.md` item records the missing Stop for a later card.
- **No source-of-truth doc changes** (reuses). `docs/CONCEPT.md`, `docs/architecture/card-moves.md` and
  `docs/architecture/preview-service.md` say "the time limit" and name no number.

## Non-goals

- Cutting test time, or any change to a test, a test's limit or the vitest config.
- Stopping a run that prints nothing for a while.
- A second run for a run that ran too long: it still gets none.
- A per-project setting for the limit, or a seam to set it from a test.
- Holding other cards' turns while Ship tests.

## Design

**The constant.** `hive.ts:173` becomes `const LANDING_TEST_LIMIT_MS = 60 * 60_000;`. Its doc comment says, in the
file's own voice:

- the limit is per run, on the squash;
- beside two other cards' full suites, the hive's own `npm test` passes but takes 1733 to 1767 s on Windows, so
  20 minutes failed landings that would have passed;
- 60 minutes is about 2× the worst loaded run;
- the source is `docs/changelog/2026-12-19-backend-tests-beside-two-suites.md`.

**The changelog entry**, `docs/changelog/2026-12-20-landing-test-limit-60-minutes.md`. Its lead says that Ship now
gives a landing's test run 60 minutes, so a loaded root `npm test` lands. Its `## Detail` records:

- the measured times from `2026-12-19-backend-tests-beside-two-suites`: proof runs 1733 s, 1767 s and 1748 s, and
  1960 s at that card's base commit;
- the full hold, as the Key decision gives it: no Stop, Pause, Delete card, Back to Build, Back to Try it or Restart
  and update while the tests run; a hung command held for 60 minutes; 2 h of tests per squash, and up to 3 squashes;
- that it revisits the 20 minutes of `2026-12-02-backend-suite-passes-on-windows`;
- what it doesn't cover: loads heavier than two other suites, and Mac or Linux;
- that the running hive keeps the old limit until it restarts on the new main.

**`docs/CLAUDE_TODO.md`.** The item "A full test run beside other suites outruns Ship's 20-minute limit on Windows"
is the list's second item, not its first, as the brief says. It drops its title and its first sentence. It keeps two
open points under a new title, "Two backend tests can still fail under load on Windows":

- beside a third suite, `src/rulebook/index.test.ts` "refuses a rulebook that changed on main since Edit, then Save
  over it replaces it" took 37.0 s against its 30 s;
- `src/preview/windowsProcesses.test.ts` "keeps a command line's “ ” and ø in Constrained Language Mode, in both
  calls" failed once at 2.1 s, and its cause is unknown.

The card also adds one item, "A landing's test run has no Stop". It names what waits while the tests run, as the Key
decision gives it. It says that a hung test command holds the card for `LANDING_TEST_LIMIT_MS`, 60 minutes, and that
only ending the hive's process gets out sooner. It cites `2026-12-20-landing-test-limit-60-minutes`.

**When the new limit holds.** The hive reads the constant when it starts, from the code it runs on main. This card's
own landing still runs under 1200 s. Land it while no other card runs a full suite.

## Open questions

- **Q:** Is "Two backend tests can still fail under load on Windows" the right title for the item that stays in
  `docs/CLAUDE_TODO.md`? **Default:** yes. It names both open points and no longer names Ship's limit.

## Alternatives considered

- **Cut test time.** The 2026-12-19 card already cut git processes, and the suite still took 1733–1767 s beside two
  loads. A second 33% cut would take much more work than one constant.
- **Stop a run on silence instead of on total time.** A test run under load is slow, not silent, so the rule would
  rarely fire. Out of scope, by the brief.
- **30 or 45 minutes.** 1767 s leaves 33 s under 30 minutes and 933 s under 45. A heavier load, such as a third
  suite, would fail both again. The blind review offered 45 minutes to shorten a hung run's hold; the person kept 60.
- **A Stop for the landing's test run, in this card.** Rejected by the person: it grows a minor card into
  `laneActions.ts`, `Hive.stop`, `runToEnd`, tests and docs. The `docs/CLAUDE_TODO.md` item keeps it for later.
- **Name the hold, with no follow-up.** Rejected by the person: the missing Stop would then live only in a changelog
  entry.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One constant, its comment, one changelog entry and two `CLAUDE_TODO.md` edits, then
  `npm test` and `npm run typecheck`. Nothing here needs judgment past the words, and nothing splits.
