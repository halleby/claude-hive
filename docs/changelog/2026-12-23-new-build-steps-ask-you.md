# A spec change that puts a step in Build asks you first

After sign-off, the hive already asked when a spec change took your yes from a step outside the repo. It now also asks
when a change moves a step from after the landing into Build, or adds a step that runs in Build. Until you answer, the
card keeps the steps you signed off, and the new Build step doesn't run.

## Detail

- `stepAsks` in `board/steps.ts` replaces `droppedYes`. The keep answer is always the recommended one: "Keep the yes",
  "Keep it after the landing" or "Wait for my yes".
- A developer that carries on in Build while the question waits is told which steps not to run (`heldStepsLine`).
- Each step is accepted on its own (`acceptedResult`): one yes never lets another changed step through, and a keeper that
  doesn't put a step back is asked about it again. "Let it run in Build" sends the card back to Build, where the step
  runs; Check then reads it back.
- The accept answer says what it does from the spec as it reads then (runs in Build, runs after the landing, or goes). If
  the spec changed again before you answer, the step is asked anew.
- An amendment with such a change doesn't sign off by itself: Sign off is yours, and a note names the step.
- A step that got safer (into "Waits for your yes" or "Runs after the landing") asks nothing.
