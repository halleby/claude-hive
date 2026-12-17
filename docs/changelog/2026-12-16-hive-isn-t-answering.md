# A request with no answer says "The hive isn't answering"

A press or read that gets no answer from the hive now shows "The hive isn't answering. It may be starting.", never the
browser's "Failed to fetch". `send()` in `packages/frontend/src/api/client.ts` throws a `NoAnswerError` for a failed
fetch, a body that breaks off, or a read that times out. New idea's Add & start line says the no-answer once: "The hive
didn't answer, so the idea may be added already."

## Detail
- **`NoAnswerError` is not an `HttpError`.** `NewIdea.tsx`'s `refused()`, `restart.tsx` and `phonePush.ts` check
  `instanceof HttpError` with a status, so each takes the same branch as before. The message is the exported
  `NO_ANSWER`, and the browser's `TypeError` or `AbortError` stays as `cause`.
- **Rejected:** an `HttpError` with status 0, since `refused()` would read it as a refusal and unlock New idea's form;
  a match on the text "Failed to fetch" in each caller, since Chrome, Firefox and Safari word it differently; a plain
  `Error` with the new message, which a caller could tell apart only by its text.
- **A timed-out read is a no-answer.** `request()`'s own `AbortController` is the only abort signal, so every
  `AbortError` that reaches `send()` is a timeout. There is no separate timeout text.
- **New idea's 5xx line is unchanged:** "…may be added already: {message}", as `2026-11-30-add-and-start` set it.
  `noAnswer.reason` is null only for a `NoAnswerError`.
- **Lines that add their own full stop don't change.** `Rulebook.tsx` and `cardsInProgress.ts` strip the message's
  final full stop before "Not saved: …." and "Couldn't save the order: …." add one.
- **Out of scope:** a banner that says the hive is down before a press, a retry once the hive answers again, the
  phone's Pair page (its own Meshnet line), and the event stream's reconnect, which uses `EventSource`.
- **Not verified live:** Restart and update in the card's app. The app runs on branch `hive/<card>`, so the panel
  greys the button. `RestartPanel.test.tsx` checks the press instead.
