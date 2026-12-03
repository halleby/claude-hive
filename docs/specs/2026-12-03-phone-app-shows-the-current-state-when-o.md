# Phone app shows the current state when opened

When you tap a hive notification on the phone, or switch back to the app, the app shows what it showed when it was
last in front, and only catches up after a manual refresh. Two things cause it. A tap on an open app only focuses it
and routes in place (`notificationclick` posts `{ open: path }`), so a page already showing loads nothing again. And
the event stream can die without notice while Android has the app in the background, so nothing reloads when the
app comes back, and no live update arrives afterwards. The fix: the phone app closes its event stream when it leaves
the front and opens a fresh one when it comes back, and also on every notification tap. Every page already refetches
when the stream opens, so Home, its count and the open card catch up with no per-page code. A reply being written at
that moment shows its activity line until its block is done, never half a sentence, and a quiet "Catching up…" line
shows when the hive takes more than 2 s to answer. The version check that reloads desktop pages after Restart and
update now runs on the phone too.

## Outcome

**What you get:**

- A tap on a hive notification opens its card or Home showing the current state within a second or two of the hive
  answering, with no refresh, whether the app was closed, in the background, or already on that page. When the hive
  takes longer than 2 s, a quiet "Catching up…" line says so until it answers.
- Switching back to the app from recent apps or the home screen catches up the same way, and live updates keep
  arriving afterwards.
- A reply being written when you come back shows its activity line until its block is done, then the whole block,
  never a reply that starts mid-sentence.
- After Restart and update, the phone app switches to the new version the next time it comes to the front.
- Words you hadn't sent stay in their box through all of it.

**How to verify.** The phone bullets are checked on the live hive after landing, with the Android phone paired to it
and the hive installed as an app. The card's own copy in Try it runs on another port, so it would need its own
pairing, and Restart and update refuses it.

- Before landing: the frontend tests pass, and they include a page at phone width that reloads when `/api/health`
  reports another version, and a phone-app page that reopens its stream on a return and on a tap.
- Leave the app on Home in the background with the screen off for 10 minutes. Meanwhile let a card join Home (a
  Refine turn ends). Tap its notification: the card shows the turn's reply within about 2 s. Back to Home: the list
  and the count match the desktop's.
- Leave the app on a card's page, once in front and once in the background, let that card's turn end, and tap its
  notification: the reply shows within a couple of seconds, with no refresh. Come back while the session is writing a
  reply: the card shows its activity line, then the whole block.
- Switch back to the app from recent apps, then Park a card on the desktop: the phone's Home drops it within a couple
  of seconds without being touched. With Meshnet off on the phone, switch away and back: after about 2 s "Catching
  up…" shows under the header. Turn Meshnet on: the line goes and the page catches up.
- Type words in a card's reply box and switch away. Restart and update the hive from the desktop, then bring the app
  back: ☰ shows the new version, and the words are still in the box.
- On the desktop, switch to another tab and back: the Network panel shows no new `/api/events` request.

## Key decisions

- **Catching up uses the stream's reopen** (extends). A fresh stream's `onopen` runs every `onStreamOpen` listener.
  Home's list and count (`ForYouProvider`), the In progress tiles, the open card (`useCardLive`), a project chat and
  the usage meter all refetch there already, so no page needs new code to catch up.
- **A reply being written is held back after a stream open** (new). Deltas carry no block id, and the ones sent while
  the stream was down are gone, so the text so far can't be rebuilt. After a refetch that follows any stream open but
  the page's first, the card, a project chat and a session's feed drop the partial bubble and ignore deltas until that
  block lands. The
  chat then shows its activity line ("Thinking…" or a tool's line), as it does before the first delta.
- **A "Catching up…" line on the phone** (new). It shows when a reopen has waited 2 s without the stream opening, and
  goes when it opens. It's a phone-app line only, fed from `api/events.ts`. The desktop never asks for a reopen, so it
  never shows there.
- **The phone's stream lives only while the app is in front** (diverges). `api/events.ts` keeps one `EventSource` for
  the page's whole life, because a reopen on every route change lost events. On the phone, the stream closes when the
  page is hidden and a fresh one opens when it's visible. The two triggers are rare and every open refetches, so
  nothing is lost, and Android can't leave a stream that looks open but is dead. The desktop keeps its one stream.
- **A notification tap reopens too** (extends). The worker's `{ open: path }` message, which today only navigates,
  also asks for a reopen, so a tap on the page already showing loads it again. `sw.js` doesn't change.
- **One reopen per return** (new). A tap that also brings the app to the front asks twice. A request while a stream
  is connecting, or less than 2 s after it opened, does nothing.
- **Phone only, started where the phone app starts** (reuses). The triggers are registered in `startPhoneApp`
  (`components/phoneApp.ts`), which runs only for a phone paired over https, as the worker's message handler already
  is. The desktop's page and the loopback page register nothing.
- **The version check runs on every page** (extends). `RestartProvider` reads `/api/health` on every stream open and
  reloads onto a new version, but today it skips any page at phone width. The skip now covers only what a phone can't
  use: the `/api/restart` read and the restarting screen. A paired phone may read `/api/health`.
- **Unsent text uses what's there** (reuses). A reopen remounts nothing, so every box keeps its words. The version
  reload saves them with `saveUnsent()` first, as on the desktop
  (`docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md`, The page).
- **No server change** (reuses). `/api/events`, its 15 s ping, the push payloads and the worker stay as they are.

## Goals

- A tap or a return shows the current state in a second or two, without a refresh.
- Live updates keep arriving once the app is back in front.
- The phone app follows the hive onto a new version by itself.

## Non-goals

- The desktop page. It keeps its one stream and doesn't reopen on a tab switch.
- Push delivery, the notifications' texts and the phone's notification switches.
- What the app shows when it can't reach the hive (the kept shell, Can't reach).
- Phones other than Android Chrome.
- A stream that dies while the app stays in front (see Alternatives considered).
- Pages that don't refetch on a reconnect today, such as History and Tokens. They behave as they do after a hive
  restart on the desktop.

## Design

### When the phone app reopens its stream

`startPhoneApp` adds two triggers, and removes them in `stopPhoneApp` with the rest:

- **`visibilitychange`.** Hidden: the stream closes, and stays closed until the app is back. Visible: a fresh
  stream opens. Screen off, the home screen, another app, recent apps and a tap that focuses the app all go through
  here. The visible trigger always asks for a reopen, whether or not the hidden one ran, since Android doesn't always
  report hidden before it freezes the page.
- **The worker's `{ open: path }` message.** It routes to `path` as today, then asks for a reopen. This covers a tap
  while the app is already in front, where visibility doesn't change.

A tap on a closed app is already right: the worker opens a new window, and a fresh load fetches everything.

The same page runs paired in a Chrome tab as well as installed, and both get the triggers. Nothing tells them apart.

### `api/events.ts`

Two new exports beside `ensureSource`:

- **`pauseStream()`** closes the `EventSource`, clears `source`, and holds the stream closed: until the next
  `reopenStream()`, a subscriber mounting doesn't open one. Closing fires no `onerror`, so `PhoneGate` doesn't read
  its status again.
- **`reopenStream()`** ends any pause, closes whatever stream is there (it may look open and be dead), and opens a
  fresh one with the same handlers. Its `onopen` posts presence and runs every open listener, as any reconnect does
  now. When a stream is there and is `CONNECTING`, or opened less than 2 s ago, the request does nothing. That also
  covers the browser's own retry after a drop: its open refetches anyway. A paused stream isn't there, so a reopen
  after a pause always opens one, however quickly you came back.

It also gains two things the sections below use:

- **`onStreamOpen` says whether the open is the page's first.** A listener is called with `{ first }`, so the live
  hooks can tell a refetch after a gap from the page's first load.
- **Whether the page is catching up,** read with `useCatchingUp()`. It turns true when a `reopenStream()` that opened
  a stream has waited 2 s without `onopen`, and false at `onopen` or `pauseStream()`.

The comment that says the stream stays open for the page's whole life gains the phone's exception.

### What catches up

Everything mounted that refetches on `onStreamOpen`: Home's list, the header's count, the In progress tiles, the
Projects filter's projects, the usage meter, the open card, a project chat and its list, the Board, Ideas, Settings
with the phone's own panels, and a session's feed. `PhoneGate` reads `/api/pair` again too, as it does on any open. Each
is one GET, so once the hive answers the page is current in a second or two. Until then it shows what it had, and
after 2 s the "Catching up…" line.

### A reply being written

The deltas sent while the stream was down are lost, and the card read holds finished blocks only, so the bubble can't
be rebuilt. After a refetch that follows any stream open but the page's first, the chat holds the reply back:

- **The card** (`useCardLive`, `cardState.ts`). The load marks the card held. While held, `chat.delta` is dropped,
  so the bubble stays empty and `ChatLog` shows the activity line, or "Thinking…" while the turn runs, as before a
  block's first delta. A `chat.message` that isn't yours (the block landing, or an error line) and the turn's end
  clear the mark.
- **A project chat** (`useProjectChatLive`). Today a refetch keeps the bubble's text, which after a gap would join
  text across it. A refetch after an open starts the bubble empty and holds deltas the same way.
- **A session's feed** (`useSessionFeedLive`). After an open the bubble empties, and deltas are held until a refetch
  lands a new text block or the session's turn ends.

When no block was being written at the reopen, the next block is held back too: it arrives whole instead of word by
word. Deltas carry no block id, so the page can't tell the two apart without a server change. On the desktop the
stream opens again only after a drop, where the bubble was wrong in the same way, so the rule helps there too.

### The "Catching up…" line

A one-line strip under the phone's header, "Catching up…", in muted ink on the page's ground, with `role="status"`.
It shows only in the paired phone app, while `useCatchingUp()` is true. It's still, with no animation, and has no status
colour, since it isn't a card's state. Its CSS module uses only role tokens, at the phone's sizes. It stays until the
stream opens, however long, while the browser retries every few seconds by itself. What to say when the hive stays
out of reach is left to the can't-reach work. A stream the browser itself retries after a drop, with no reopen asked
for, shows no line.

### Following a new version

In `RestartProvider` (`components/restart.tsx`), the `useStreamOpen` handler stops returning early at phone width.
It still calls `load()`, which returns at once at phone width (the phone's `/api/restart` is a 403 anyway). Then it
reads `/api/health` on every page and applies the rule it applies today: reload when the version differs from
`APP_VERSION`, at most once per server version (`hive.reloadedFor`), after `saveUnsent()`. The `restart.updated`
handler keeps its phone-width skip, so a phone shows no restarting screen.

On the phone this runs on two occasions:

- **The app is in front during the restart.** Its stream drops and the browser reconnects by itself once the hive is
  back.
- **The app is in the background.** The reopen on return.

The reload is a navigation, so Chrome also checks `/sw.js`, and a changed worker takes over by itself (`skipWaiting`,
`clients.claim`). If the network takes longer than 4 s and the worker answers with the kept shell, the old page meets
the new hive. The once-per-version mark keeps that from looping, as on the desktop.

A narrow desktop window, which today skips the check as well, now reloads onto a new version like a wide one. That is
what the restart spec asks of open pages.

### Docs

CONCEPT.md, The Page: one sentence that the phone app catches up each time it comes to the front or a notification
is tapped, and that it reloads onto a new version when it next comes to the front ("Restart and update … Not on a
phone" keeps meaning the panel). ARCHITECTURE.md: the Remote access row's sentence on the worker and phone app, and
the restart reload in Restarts and Long Waits. DESIGN-PRINCIPLES.md, Phone width: one line on the "Catching up…"
strip. A changelog entry, `phone-app-catches-up-on-return`.

## Open questions

- **Q:** Should a tap that opens a different page keep the words you were typing on the page you left (through
  `saveUnsent()`, so they come back when you return)? **Default:** no. It's an ordinary navigation, like a link on the
  desktop. The catch-up and the version reload are what must keep the words, and they do.
- **Q:** Is 2 s the right window for coalescing a tap with the return to the front? **Default:** yes. Both arrive
  within a few hundred milliseconds, and a second refetch is harmless if they don't.

## Alternatives considered

- **Reload the whole page on every return.** Simple and sure, but slower on Meshnet (it goes through the worker's 4 s
  wait), it flashes, it loses the scroll position, and it would need the unsent-text save every time. Rejected.
- **The worker navigates the window** (`client.navigate(path)`) on a tap. It has the same costs as a reload, and it
  doesn't cover a return from recent apps. Rejected.
- **Refetch on return and keep the stream.** Calling the open listeners would load the page once, but would leave a
  possibly dead stream in place, so live updates would stop after the catch-up. Rejected.
- **A liveness watchdog:** the server sends a data ping, and the page reopens after 45 s of silence. It would also
  catch a stream that dies while the app stays in front. But it changes the server and the desktop, and the brief's
  case is the background. Not now.
- **Let the reply restart mid-sentence, and say so.** Rejected at the review: from your return onwards, the bubble
  would read as a broken reply.
- **Close the stream only after 30 s hidden,** so a quick switch loses nothing. Rejected at the review: a stream that
  dies during a short absence would go uncaught.
- **Carry the block's text so far in the card read.** Rejected at the review: it's a server change, for what the page
  can hold back by itself.
- **No marker while catching up,** with the Outcome worded "once the hive answers", or left to the can't-reach work.
  Rejected at the review: while Meshnet wakes, the old state would show as current, which is the brief's symptom.
- **Check the phone bullets on a scratch clone paired to the phone, or on the card's copy restarted with another
  `APP_VERSION`.** Rejected at the review: they're checked on the live hive after landing, and tests run before.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead first settles `api/events.ts`: pause, reopen and its coalescing,
  `onStreamOpen`'s `{ first }`, and `useCatchingUp()`. Then a subagent adds the hold-back to `cardState.ts` and
  `useCardLive.ts`, `useProjectChatLive.ts` and its state, and `useSessionFeedLive.ts`, with their tests. Meanwhile
  the lead builds the triggers in `components/phoneApp.ts`, the version check in `components/restart.tsx`, the
  "Catching up…" line and the docs.
- **Opus 5.5 lead, Sonnet 5.5 for the hold-back.** The lead's page-lifecycle edge cases (a frozen page, a stream that
  looks open) are where a wrong guess silently stops live updates. The hold-back applies one settled rule to three
  hooks.
