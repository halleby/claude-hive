# The phone app catches up when it comes back or a notification is tapped

The paired phone (`2026-12-02-phone-app-and-push-notifications`) closes its event stream while hidden and opens a fresh
one when it's back in front or a notification is tapped, so every page refetches and live updates keep arriving. A
reply being written then shows its activity line until its block lands, "Catching up…" shows when the hive takes over
2 s, and the version reload of `2026-12-02-restart-and-update-from-the-page` now runs on the phone too.
Spec: `docs/specs/2026-12-03-phone-app-shows-the-current-state-when-o.md`.

## Detail
- Rejected reloading the whole page on every return: slower on Meshnet (it goes through the worker's 4 s wait), a
  flash, a lost scroll position, and an unsent-text save every time.
- Rejected the worker navigating the window (`client.navigate`) on a tap: a reload's costs, and it misses a return
  from recent apps.
- Rejected a liveness watchdog (a data ping, and a reopen after 45 s of silence): it changes the server and the
  desktop. It would also catch the gap left open here.
- Rejected carrying the block's text so far in the card read: a server change for what the page can hold back itself.
- `api/events.ts` keeps one `EventSource` on the desktop. Only `startPhoneApp` calls `pauseStream` and `reopenStream`,
  so a tab switch on the desktop opens nothing. A reopen while a stream connects, or within 2 s of its open, does
  nothing, so a tap that also brings the app to the front opens one stream.
- The catching-up state lives in `api/catchingUp.ts`, not `api/events.ts`, so the tests that mock `api/events` with a
  factory need no new export.
- Known gap: a stream that dies while the app stays in front isn't caught; the browser's own retry is all there is.
- Known gap: History and Tokens don't refetch on a stream open, so they behave as after a hive restart on the desktop.
- Known gap: when no block was being written at the reopen, the next block is held back too and arrives whole, since
  deltas carry no block id.
- Known gap, session feed: its hold clears on a refetch that lands a text block after the open's own refetch, and
  `remainingStream` trims the landed block's tail. A tail under its 20-character overlap, with the next block's text
  already after it, isn't trimmed, so the bubble can start with that tail.
- On the paired phone the page's first load holds a reply being written too, while the card, chat or session has a
  turn running: a tap on a closed app, or a page Android discarded and Chrome reloads on return, otherwise met the
  block from its middle. It keys on the `{ first: true }` open, so a page the phone moves to later streams as before.
  The desktop still streams a card opened mid-reply from the delta it joins at.
- The project chat's after-gap load starts its activity line empty, as the card's does: a chat whose turn ended during
  the gap lost the idle that would clear it, and the finished reply showed under a working line.
- The project chat's refetch after a stream open now starts its bubble empty. The test that kept the bubble across a
  stream open was re-pointed, with the owner's agreement, to a `projectChat.updated` refetch, which still keeps it.
- Not verified before landing: every phone bullet of the spec's How to verify, and the line's look on the phone. The
  card's own copy runs on another port and would need its own pairing, and Restart and update refuses it, so they're
  checked on the live hive after landing.
