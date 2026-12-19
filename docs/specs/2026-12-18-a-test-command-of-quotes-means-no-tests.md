# A test command of quotes means no tests

The setup saved the GBA card's test command in gotm-builder as the two characters `""`. `landingTests` in
`packages/backend/src/hive.ts` trims it, finds it non-empty and runs it on the squash. `sh` then looks for a command
with an empty name and exits 127. Ship sends the card to Build, where the developer can't fix it. This card adds one
check, `isEmptyCommand`, in `packages/backend/src/spec/reports.ts`. A command of only straight quotes and white space
counts as no command. `parseSetupReport` saves such a test command as `""`, and `landingTests` reads a saved one as
none.

## Outcome

**What you get:**

- A card whose saved test command is only quotes and spaces (`""`, `''`, `" "`) lands with "No tests ran: the setup
  found no test command." in Ship's chat. Ship no longer sends it to Build.
- Before Land on main, Ship's panel shows no test command for such a card.
- A new setup whose report gives such a test command saves it as empty. The developer's and reviewer's messages and
  Try it's Worktree fold then show no Tests line.

**How to verify:**

- Give a card in Ship the saved test command `""`. Press Land on main. Ship's chat says "No tests ran: the setup found
  no test command.", and the card lands on main.
- Do the same with `''` and with `" "`. The result is the same.
- Let a setup report `test: "\"\""`. The card's saved setup has `test: ""`. The backend tests check this: only a new
  setup session gives such a report, so a tester can't make one from the page. Try it's Worktree fold already hides
  an empty test command, and this card doesn't change it.
- A card with the test command `echo tests ok` still runs it: Ship's chat says "Running the tests on it: echo tests ok".
- `npm test` and `npm run typecheck` pass in `packages/backend`.

## The result

- **What:** The hive app: Ship reads a test command of only quotes and spaces as no tests.
- **Goes to:** The app, on main when the card lands.
- **Steps outside the repo:** none.

## Key decisions

- **One check, two callers** (new). `export function isEmptyCommand(text: string): boolean` in `spec/reports.ts`
  returns true for `/^["'\s]*$/`. `parseSetupReport` and `landingTests` both call it, so the two places can't disagree.
  `hive.ts` already imports from `spec/reports.ts`.
- **Fix at the parse and at the landing** (extends). The parse fixes every new setup. The landing also fixes a setup
  that is already saved, such as the GBA card's. Neither fix alone covers both.
- **Which characters count** (new). Straight double quotes, straight single quotes and white space only, as the brief
  says. Words such as `none`, `n/a` or `-` stay commands.
- **The landing's words stay** (reuses). `landingTests` returns the same `why`, "the setup found no test command", that
  an empty command gets today. `shipPlan` and the landing's `No tests ran: …` note need no change.
- **No refusal** (reuses). `parseSetupReport` doesn't refuse a report for such a command. The setup ends done, as it
  does for `""` today.

## Goals

- A test command of only quotes and spaces never runs on the squash.
- The GBA card in gotm-builder can land once this is on main and the hive restarts.

## Non-goals

- Words such as `none`, `n/a` or `-` as a test command.
- A check that a real test command exists or runs before the landing.
- Moving the GBA card on by hand.
- A setup that is already saved with `""` keeps its `Tests: ""` line in `runningText` and the Worktree fold. "Prepare
  it again" replaces it. Only the landing reads the saved value through the new check.
- A change to `SETUP_SCHEMA`'s description of `test`. It already says "empty if there are none".

## Design

### The check

In `packages/backend/src/spec/reports.ts`, near `parseSetupReport`:

```ts
/** True for a command that runs nothing: empty, or only straight quotes and white space, such as `""`. */
export function isEmptyCommand(text: string): boolean {
  return /^["'\s]*$/.test(text);
}
```

### The parse

`parseSetupReport` stores `test: isEmptyCommand(raw.test) ? "" : raw.test`. Every other test command stays as the
setup wrote it. A command of white space only also becomes `""`. Today it is stored as is.

### The landing

`landingTests` in `hive.ts` replaces its `!card.setup.test.trim()` check with `isEmptyCommand(card.setup.test)`. The
rest is unchanged: a real command is still returned trimmed. `shipPlan` then gives `tests: null` with the same
`noTestsReason`, and `land` notes `No tests ran: the setup found no test command.`

### What follows without a change

- `runningText` (`hive.ts:751`) and `WorktreeFold` (`packages/frontend/src/components/TryItPanel.tsx:294`, `:337`)
  show a Tests line only for a truthy `setup.test`. A new setup with `""` now stores `""`, so neither shows one.
- The setup's run of the app and its seeder don't read `test`.

## Open questions

- **Q:** Should typographic quotes (`“”`, `‘’`) and backticks also count? **Default:** no. The brief names straight
  quotes only, and the GBA card wrote straight ones. A later card can widen the pattern.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** One helper, two call sites and their tests in `spec/reports.test.ts` and
  `ship.test.ts` (its `inShip({ test })` option sets the saved command). Nothing in it needs a design call.

## Amendments

- 2026-12-18: How to verify, bullet 3, now says the backend tests check the saved value, and the fold is unchanged. A tester can't make a setup report `""` from the page.
