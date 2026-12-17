# A held chat message's test passes after midnight

The test "keeps a message sent meanwhile, starts no turn, and sends both as one turn at the lift" in
`packages/backend/src/chats.test.ts` fails late in the evening. It sets `RESET` 72 minutes from now and matches the
hive's held line with `HELD = /^The 5-hour limit holds, so this is sent at /`. After 22:48 the reset falls on the
next day, and `resetWhen` in `packages/backend/src/hive.ts:933` rightly writes "sent on Fri 11 Dec at 00:15". The fix
makes the test expect the whole held line, built with `resetWhen(RESET)`, as `usageLimit.test.ts:470` already does.
Two assertions in `packages/backend/src/seeder.test.ts`, at lines 404 and 423, have the same defect: they match
`It resets at \d\d:\d\d\.` against a line that `resetWhen` writes. They get the same fix, so `npm test` in
`packages/backend` passes at any hour. The hive's own words don't change.

## Outcome

**What you get:**

- The held-message test in `chats.test.ts` passes at any hour of the day, also when the reset falls on the next day.
- The two seeder tests that read the limit line, in `seeder.test.ts`, pass at any hour too.
- The item "A chat test fails late in the evening" is gone from `docs/CLAUDE_TODO.md`.

**How to verify:**

- Run `npm test` and `npm run typecheck` in `packages/backend`: both pass.
- Read the test at `chats.test.ts` "keeps a message sent meanwhile…": it expects the full line with
  `resetWhen(RESET)`, and `HELD` no longer exists in the file.
- Read `seeder.test.ts` at the two seeder limit lines: each expects its whole line with `resetWhen(RESET)`, and
  neither has the regex `It resets at \d\d:\d\d` any more.
- In PowerShell, set `$env:TZ` to a zone where the local time is now between 22:48 and 23:59, such as
  `$env:TZ = 'Etc/GMT-4'` (`Etc/GMT-N` means UTC+N). Git Bash drops `TZ` before Node starts, so use PowerShell.
  Run `node -e "console.log(new Date().toString())"` and confirm the time. Then run
  `npx vitest run src/chats.test.ts src/seeder.test.ts` in `packages/backend`: both files pass, with the reset on
  the next day.

## The result

- **What:** Fixed tests in `packages/backend/src/chats.test.ts` and `packages/backend/src/seeder.test.ts`.
- **Goes to:** `packages/backend/src/chats.test.ts` and `packages/backend/src/seeder.test.ts`
- **Steps outside the repo:** none.

## Key decisions

- **Match the whole line** (reuses). The test expects
  `` `The 5-hour limit holds, so this is sent ${resetWhen(RESET)}, or as soon as the limit lifts. Retry all sends it now.` ``
  with `toBe`, the same text and pattern as `usageLimit.test.ts:470`. The person picked this in Refine, which is
  the yes that this test edit needs.
- **The seeder tests get the same fix** (extends). `seeder.test.ts:404` and `:423` change from `toMatch` with
  `It resets at \d\d:\d\d\.` to `toBe` on the whole line with `resetWhen(RESET)`. The blind review found them, and
  the person said yes to these two test edits in Spec. Without them `npm test` and Ship still fail from 22:48 to
  23:59.
- **Build the expected text with `resetWhen`, not `heldMessageLine`** (reuses). `heldMessageLine` in
  `hive.ts:956` writes the line under test, so expecting its own output would test nothing. `resetWhen` gives only the
  time words, and the test spells the rest of the line out.
- **No fake clock** (reuses). The suite keeps the real clock and the 72-minute `RESET` in `beforeEach`. The person
  ruled a fake clock out in Refine.
- **The hive's words stay** (reuses). `resetWhen`, `whenItLifts`, `resetWords` and `heldMessageLine` are right and
  don't change.

## Non-goals

- Other tests on the real clock, such as the 72-minute `RESET` in `usageLimit.test.ts`.
- The Windows tests that fail under load, the next item in `docs/CLAUDE_TODO.md`.

## Design

Four edits, all outside app code:

1. **`packages/backend/src/chats.test.ts`.**
   - Add `resetWhen` to the import from `./hive` on line 13.
   - Delete the `HELD` constant on line 1018. Line 1078 is its only use.
   - On line 1078, replace `expect(hiveLines(chatId).at(-1)).toMatch(HELD)` with a `toBe` on the whole line, as in
     Key decisions.
2. **`packages/backend/src/seeder.test.ts`.**
   - Add `resetWhen` to the import from `./hive` on line 14.
   - On line 404, expect
     `` `The seeder hit the 5-hour limit. It resets ${resetWhen(RESET)}. Retry then, or after you switch account.` ``
     with `toBe`. `hive.ts:8832` writes this line.
   - On line 423, expect `` `The seeder didn't run: the 5-hour limit holds. It resets ${resetWhen(RESET)}. Retry then.` ``
     with `toBe`. `hive.ts:4807` writes this line.
   - `RESET` stays as line 133 sets it.
3. **`docs/CLAUDE_TODO.md`.** Remove the item "A chat test fails late in the evening" (lines 22–24). The item said to
   ask before the test edit; the Refine pick was that ask.
4. **`docs/changelog/2026-12-16-held-chat-line-test-at-any-hour.md`.** The lead says the chat test and the two seeder
   tests now expect their whole lines from `resetWhen(RESET)`, so they pass after midnight. `## Detail` records the rejected fake clock and the
   gap below.

**A gap that stays.** `resetWords` compares the reset with `new Date()` each time it runs. The hive writes the line,
and the test then calls `resetWhen(RESET)` a few milliseconds later. If midnight falls between those two calls, the
day words differ and the test fails once. The seeder tests and `usageLimit.test.ts` have the same window. The window is milliseconds wide,
against the 72 minutes of failures each evening today.

## Open questions

- **Q:** Should the changelog's Detail name the millisecond window at midnight as a known gap? **Default:** yes, in
  one line, so a later failure at 00:00 is easy to find with grep.

## Alternatives considered

- **A fake clock in the suite** (`vi.useFakeTimers` with a fixed noon). It removes the midnight window too, but it
  changes the whole `describe` block for one assertion. The person chose the whole line in Refine instead.
- **A looser regex** such as `/so this is sent (at|on) /`. It passes at any hour but checks less of the line than
  `usageLimit.test.ts` does. Rejected: the whole line is the stronger check for the same effort.
- **Keep the scope to `chats.test.ts`,** and list the two seeder assertions in Non-goals and `docs/CLAUDE_TODO.md`.
  Rejected in Spec: `npm test` and Ship would still fail from 22:48 to 23:59.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Three assertions and two imports in two test files, plus two doc edits. The text to
  expect is settled here, so the work needs no design calls.
