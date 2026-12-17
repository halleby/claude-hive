# Say the hive isn't answering instead of "Failed to fetch"

When the hive is down, a press on a page Chrome kept open shows the browser's own "Failed to fetch". On 2026-12-13
☰'s Restart and update showed only that after a Windows Update restart. This card turns every request that gets no
answer into the hive's own words: "The hive isn't answering. It may be starting." The change sits in `send()` in
`packages/frontend/src/api/client.ts`, the one place every press and read goes through. A new error class,
`NoAnswerError`, carries the words, so a caller can still tell "no answer" from "an answer with an error status".

## Outcome

**What you get:**

- A press or read that gets no answer from the hive shows "The hive isn't answering. It may be starting.", never
  "Failed to fetch". This holds for Restart and update and for every other press.
- A read that times out shows the same words.
- An answer with an error status still shows the hive's own message, as now.
- New idea's Add & start line says the no-answer once: "The hive didn't answer, so the idea may be added already."

**How to verify:**

- Open the card's app on Projects, and type a folder in Project path. Stop the app's server, and keep the tab open.
  Press Add. The page shows "The hive isn't answering. It may be starting.", and no "Failed to fetch".
- Start the server again. Open New idea and type an idea while the server runs. Then stop the server, and press Add &
  start. The form shows "The hive didn't answer, so the idea may be added already." once, with no second sentence
  about the hive, and Add & start stays.
- Start the server again and press Add & start. The idea is added once and starts.
- On Projects, add a folder that has files and isn't a git repo. The page shows the hive's own refusal ("… isn't a
  git repo and has files in it. …"), as before.

## The result

- **What:** The app
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **One catch in `send()`** (extends). `send()` wraps `fetch()` and `res.text()` in one `try`. Any rejection from
  either becomes a `NoAnswerError`. Every `api.*` call goes through `send()`, so no caller changes. The `HttpError`
  throw stays outside the `try`, so an error status is never turned into a no-answer.
- **`NoAnswerError` is its own class** (new). It extends `Error`, not `HttpError`, with the message in an exported
  `NO_ANSWER` constant. `NewIdea.tsx`'s `refused()`, `restart.tsx` and `phonePush.ts` check `instanceof HttpError`
  with a status. A no-answer was never an `HttpError`, and it still isn't, so each of them takes the same branch as
  today.
- **A timed-out read is a no-answer** (extends). `request()`'s own `AbortController` is the only source of an abort
  signal, so every `AbortError` that reaches `send()` is a timeout. It gets the same words. No separate timeout text.
- **The browser's error is kept as `cause`** (new). `new NoAnswerError({ cause: err })` keeps the `TypeError` or
  `AbortError` for the console and for a test. The tsconfig's ES2023 lib has the `cause` option.
- **New idea drops the reason for a no-answer** (extends). `noAnswer.reason` becomes `string | null`. A
  `NoAnswerError` sets it to `null`, and the line ends after "may be added already." A 5xx still shows its message
  after the colon, as the 2026-11-30 `add-and-start` entry set it.

## Goals

- The hive's own words for a request with no answer, in every press and read.
- No change for an answer with an error status, or for code that checks `instanceof HttpError`.

## Non-goals

- A banner or line that says the hive is down before you press anything.
- Retrying a press by itself once the hive answers again.
- The phone's Pair page: `remote.tsx`'s `PhoneGate` catches the read and shows its own Meshnet line, not the message.
- The event stream's reconnect and the phone's "Catching up…" line. They use `EventSource`, not `send()`.
- New idea's wording for a 5xx ("The hive didn't answer" for an answer with an error status). It stays as it is.

## Design

### `send()` in `api/client.ts`

```ts
/** What a request with no answer from the hive says: the hive stopped or restarts, or a read timed out. */
export const NO_ANSWER = "The hive isn't answering. It may be starting.";

/** No answer from the hive at all: the fetch failed, its body broke off, or a read timed out. Never an HttpError. */
export class NoAnswerError extends Error {
  constructor(options?: { cause?: unknown }) {
    super(NO_ANSWER, options);
    this.name = "NoAnswerError";
  }
}

async function send<T>(...): Promise<T> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(`/api${path}`, { ... });
    text = await res.text();
  } catch (err) {
    throw new NoAnswerError({ cause: err });
  }
  // JSON parse, the 401 listeners and the HttpError throw, as now.
}
```

`res.text()` is inside the `try` because a connection that drops mid-answer rejects there with the same
`TypeError`. The hive went away before it finished, so it is a no-answer too.

`HttpError`'s doc comment changes from "A failed fetch, with no answer at all, is a plain error" to name
`NoAnswerError`. `RequestOptions`' comment changes from "throws as a fetch with no answer does" to "throws a
`NoAnswerError`".

### New idea

In `NewIdea.tsx`, `add()` and `addAgain()` set `reason: err instanceof NoAnswerError ? null : message` in
`setNoAnswer`. The line renders:

- `reason === null`: "The hive didn't answer, so the idea may be added already."
- otherwise: "The hive didn't answer, so the idea may be added already: {reason}", as now.

The note under it ("Add & start looks for it first, so it's never added twice.") stays. `refused()` is unchanged. A
`NoAnswerError` is not an `HttpError`, so it still locks the form.

### Lines that add their own full stop

`Rulebook.tsx:367` ("Not saved: {message}. …") and `InProgressColumn.tsx:202` ("Couldn't save the order:
{saveError}. …") add a full stop after the message. Both already strip the message's own final full stop where they
catch the error: `Rulebook.tsx:190` and `cardsInProgress.ts:155` use `.replace(/\.\s*$/, "")`. So `NO_ANSWER` reads
"… It may be starting. Nothing reached main, …", and neither file changes.

### Tests

`api/client.test.ts` gets the cases the brief asks for: a fetch that rejects with `TypeError("Failed to fetch")`
rejects with a `NoAnswerError` whose message is `NO_ANSWER` and that is not an `HttpError`. The existing timeout case
also asserts a `NoAnswerError`. A 500 with `{ error }` still rejects with that `HttpError`. `NewIdea.test.tsx` gets a
new case for a `NoAnswerError` on Add & start. Its existing "…: Failed to fetch" case mocks `api.newCard` directly,
so it still passes, and it stays as it is.

Restart and update gets a frontend test, beside `RestartPanel.test.tsx`'s existing cases: `api.startRestart` rejects
with a `NoAnswerError`, and the panel shows `NO_ANSWER`. The card's app can't press that button: it runs on branch
`hive/<card>`, so `refusal()` in `packages/backend/src/restart/git.ts` greys it with "Can't update: the hive's
checkout is on …, not main." So the test checks the press, and How to verify uses Add on Projects.

### Docs

The changelog entry is `docs/changelog/2026-12-16-hive-isn-t-answering.md`. The entry "A press while the hive is
down says "Failed to fetch"" leaves `docs/CLAUDE_TODO.md`, since its work lands. No doc in `docs/architecture/` or
`docs/concept/` names "Failed to fetch" or the client's error kinds, so none changes.

## Open questions

- **Q:** Should New idea's no-answer line also say "The hive may be starting."? **Default:** no. The line and its
  note already say what to do: press Add & start again.

## Alternatives considered

- **Match on the message text "Failed to fetch"** in each caller. Chrome, Firefox and Safari word it differently,
  and every caller would need the check. Rejected for the one catch in `send()`.
- **Throw an `HttpError` with status 0.** It would put a no-answer into `instanceof HttpError` branches, and
  `NewIdea`'s `refused()` would read status 0 as a refusal and unlock the form. Rejected: it breaks a contract.
- **Keep a plain `Error` with the new message.** New idea could then tell it apart only by its text. Rejected for
  a class, which a test and a caller can check.
- **Verify Restart and update on a scratch hive on `main`,** under `npm start` with its own `HIVE_DB` and
  `HIVE_PORT`. Rejected for a panel test and Add on Projects in the card's app.
- **Keep the Restart and update bullet for the live hive after the landing.** Rejected for the same reason.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two small source edits and three test files on one thread, all settled here. Nothing
  needs interpreting, and nothing can be handed off without the rest.
