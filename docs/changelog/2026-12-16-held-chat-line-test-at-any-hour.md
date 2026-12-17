# Held chat line and seeder limit lines tested at any hour

The held-message test in `packages/backend/src/chats.test.ts` and the two seeder limit-line tests in
`packages/backend/src/seeder.test.ts` now expect their whole lines, built with `resetWhen(RESET)`, as
`usageLimit.test.ts` already does. They passed only before 22:48: after that the 72-minute reset falls on the next
day, and the hive rightly writes "on Fri 11 Dec at 00:15" where the tests expected "at HH:MM".

## Detail
- Rejected a fake clock (`vi.useFakeTimers` at a fixed noon) for the suite: it changes the whole `describe` block for
  three assertions. The suites keep the real clock and the 72-minute `RESET`.
- Rejected a looser regex such as `/so this is sent (at|on) /`: it checks less of the line than the whole-line `toBe`.
- The expected text uses `resetWhen`, not `heldMessageLine`: `heldMessageLine` writes the line under test, so its own
  output would test nothing.
- Known gap: midnight window. `resetWords` compares the reset with `new Date()` each time it runs. If midnight falls
  between the hive writing the line and the test calling `resetWhen(RESET)`, milliseconds later, the day words differ
  and the test fails once. `usageLimit.test.ts` has the same window.
