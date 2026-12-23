# A setup that hits the plan's limit in Build runs again by itself

Build used to go ahead with a failed setup when the setup hit the plan's 5-hour or weekly limit there, so the developer
installed everything itself. The setup now goes back in the queue and runs when the limit lifts, and the developer waits
for it. Stop ends the setup, and Build goes ahead.

## Detail

- In the other lanes nothing changes: the setup fails with its line, and the lift runs it again (`retryOnLift`).
- One test in `usageLimit.test.ts` pinned the old Build note, and now pins the wait.
