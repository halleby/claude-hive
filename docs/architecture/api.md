# Architecture — API

```
GET    /api/board                         Projects × lanes with their cards
POST   /api/cards                         New idea { projectId, title, text, chatId?, start?, id?, waitsFor? }; start: add, then Start's move, and a failed start answers 200 with the card in Ideas and its moveError; id: the page's own UUID for the card, so a lost answer can be looked up (409 when a card has it); an add from a chat whose form waits on a card is refused with 409; waitsFor: the ids of the cards it waits for, of any project, a second naming of one dropped and anything but a list of strings refused with 400; each one is refused with 409 when gone, on main or in the idea's chain, the reason led by its title when the request lists two or more, and a list that isn't empty is refused together with start
PATCH  /api/cards/:id                     Edit an idea { title, text, waitsFor? }, only in Ideas; waitsFor left out keeps the list, an empty one clears it, and a card already in it is never refused
POST   /api/cards/:id/move                Drag { lane }
DELETE /api/cards/:id?also=              Delete card, to the bin for an hour, with its own project's ideas that wait for it: also names them, comma-separated, and must match CardDetail.deletedWith's goes or it's 409; other projects' ideas (stays) lose the wait, and the server doesn't check them; { entry } is the bin's entry. Every other /api/cards/:id route answers 404 for a binned card
GET /api/bin                             The bin's cards, the newest first: BinEntry[]
POST /api/bin/:id/restore                Restore: the card and its ideas are back; 409 while its turn still stops, or while it waits for another binned card
DELETE /api/bin/:id                      Delete for good, now; { left } lists anything git left behind
DELETE /api/bin                          Empty the bin; { left }
GET    /api/cards/:id                     The card with every lane's history
GET    /api/cards/:id/sessions            Every session the card ran, oldest first, with its transcript's state and title
GET    /api/cards/:id/sessions/:sessionId One session's feed, built from its Claude Code transcript; another card's session is a 404
GET    /api/cards/:id/tokens              What the card's sessions and subagents used: its lanes in board order, each visit a round, each with its rows
GET    /api/cards/:id/visits              The card's lane history: every visit oldest first, with its times, what sent it back, its sessions, its chat and what it produced, with how long Claude worked and the card waited for you in each, and the card's time and sizes
POST   /api/cards/:id/messages            Chat in the current lane { text }
POST   /api/cards/:id/comments            Comment { on: spec | mockup, anchor, text }
POST   /api/cards/:id/good                Leave Refine { skipMockup? } or Mockup { keep }
GET    /api/cards/:id/mockup/<path>       A file of the card's mockup folder, sandboxed and never cached
GET    /api/cards/:id/result/<path>       A file of the card's result: a prepared output path the card stores, or a Goes to file, read from the worktree; sandboxed and never cached; dotfiles and every other path are 404
POST   /api/cards/:id/run-step            Run the step: the first step still owed runs in the developer's session, then the verifier reads it back
POST   /api/cards/:id/mark-done           Mark the first step still owed done, with no read-back
GET    /api/cards/:id/mockup-shot/:shot  The picture taken of the mockup at Good, for History
POST   /api/cards/:id/keep-mockup         Commit a mockup you didn't keep, while the card is in Spec
POST   /api/cards/:id/review              Start the blind review of the spec { signoff? }
POST   /api/cards/:id/signoff             Leave Spec (refused unless the review is fresh); no options: Pause before the planner decides, and a body with `pause` gets 400
PUT    /api/cards/:id/pause-before-planner Set Pause before the planner { on }: 400 for a non-boolean, 409 outside Spec; answers the card's summary
POST   /api/cards/:id/back-to-spec        Send a blocked plan or build, a Check stopped by a severe verdict, or a failed Send back pick, back to Spec
POST   /api/cards/:id/back-to-mockup     Send a card in Spec back to Mockup before its first sign-off, its draft spec dropped; answers the card's summary; 409 with the reason
POST   /api/cards/:id/back-to-refine     Send a card in Mockup or Spec back to Refine before its first sign-off, or a card Build blocked or Check stopped, its work kept, when the lane's newest line offers it; answers the card's summary; 409 "Only a card in Build or Check can go back to Refine.", "Wait for the running turn to finish.", "That isn't on offer for this card any more." and "This card has no product owner to go back to."
POST   /api/cards/:id/narrow             Narrow the scope { text }: back to Spec with your words for the spec writer; answers the card's summary; 400 "Say what to cut." for empty text; 409 "Only a card in Build or Check can narrow its scope.", the same running-turn and not-on-offer lines, and "This card has no spec writer to go back to."
POST   /api/cards/:id/drop?also=         Drop the card, Refine through Ship: Done as Dropped, its branch kept for 30 days; also names the ideas that go with it and must match `deletedWith(...).goes`; answers the card's summary; 409 in this order "Drop ends a card from Refine through Ship. Delete an idea or a Done card.", "The card is on main. Delete it instead.", "The card is landing.", "This card is already moving.", "Build is bringing in main. Drop once the developer runs.", "The card is pausing or resuming. Drop it in a moment.", "The card waits for the restart. Drop it after the restart.", "Land on main is still checking this card. Try again in a moment.", "The ideas that wait for this card changed. Look again before you drop." and "An idea that waits for it is moving. Try again in a moment."; a paused card and a card that waits for Claude's API can be dropped
POST   /api/cards/:id/back-to-build       One more Check round for a card Check stopped, or a failed Send back pick to Build
POST   /api/cards/:id/move-on             Move a card Check stopped, couldn't review, or couldn't judge, on to Try it
POST   /api/cards/:id/versions/:v/pick    Pick a mockup version; `:v` is the version's folder name. No turn starts
POST   /api/cards/:id/feedback            Send back { text, lane? }: without a lane the keeper reads it and the card goes to Build or Spec; text is required
DELETE /api/cards/:id/send-back           Edit: clear your stored Send back words after a failed pick
POST   /api/cards/:id/stop                Stop the running turn, end a wait for Claude's API as a stopped turn, or end a landing before its push
POST   /api/cards/:id/pause               Pause the card: its turns stop, it keeps its place and starts nothing until resumed; answers the card's summary
POST   /api/cards/:id/resume              Resume a paused card: the stored turn runs again, and in Try it the app starts; answers the card's summary
POST   /api/cards/:id/park                Park the card: back to Ideas, its work kept on its branch; answers the card's summary; 409 in Ship, Done and Ideas, while Build brings in main, while a Pause or Resume runs, and while the card holds turns for the restart
POST   /api/cards/:id/seed                Prepare test data again, in Try it only: the app stops and the seeder runs again; 409 while it runs, while the card is paused or waits
POST   /api/cards/:id/retry               Send a failed turn's message again
POST   /api/cards/:id/accept              Accept in Try it { land?, discard?, owed?, untested? }: `land` is Accept & land on main, and its landing checks run first, so a 409 leaves the card in Try it; `owed` and `untested` are as in /land; `discard`, only with `land`, throws away the worktree's uncommitted work first; 400 for a `land` or `discard` that isn't true or false, and for `discard` without `land`
GET    /api/cards/:id/ship                What Land on main would do now, for a card in Try it or Ship
POST   /api/cards/:id/land                Land on main { discard?, owed?, untested? }: `owed` is your confirm for a step still owed that doesn't run after the landing, and the route refuses with 409 without it; `untested` is your confirm for a card with no finished setup, refused with 409 and "Land with no tests? The setup didn't finish." without it, after the `owed` check; answers once the card lands or is queued
POST   /api/cards/:id/leave-queue         Take a queued card out of its project's Land on main queue
POST   /api/cards/:id/back-to-tryit       Out of Ship, until Ship is built
POST   /api/cards/:id/setup               Set up the worktree (again)
POST   /api/cards/:id/app/start           Start the card's app in Try it · /app/stop · /app/restart
POST   /api/cards/:id/app/once/run        Run the setup's run-once command again, ending a running one first · /app/once/stop
PATCH  /api/cards/:id/route               Change the lanes the route leaves out { skip }: any in Refine, only a Put back in Spec before the first sign-off, 409 elsewhere and for a card with no route, 400 for an unknown lane; answers the card's summary
PUT    /api/cards/:id/ticks               Set or clear one How to verify tick in Try it { bullet, mark: pass | fail | null }
GET    /api/for-you                       Everything waiting for you, each with its lane actions and, in Try it, its app, and in Mockup, its mockup, and in Refine and Spec, what you get; and `chats`, each project chat whose question waits
GET    /api/roles                         Every role: its own text, the shared files it gets, and what its sessions get beyond them; with `shared`, the files in roles/shared/
POST   /api/for-you/:itemId               Answer { answers, signoff? }, allow { allow }, decide, press Chat about this { talk: true }, or talk it over { chat }; 409 for answers, or a second press, on a question you talk over
GET    /api/projects/:id/chats            The project's chats, newest first
POST   /api/projects/:id/chats            New chat with its first message { text }
GET    /api/chats/:id                     One chat, with its messages, question and draft
GET    /api/chats/:id/files               What the chat's scratch folder holds { files: [{ path, bytes, modifiedAt }], more, stopped }: 500 files at most, more counts the rest, stopped when the look hit its limit
GET    /api/chats/:id/files/<path>        A file of that folder: an HTML page or an SVG sandboxed, never cached; 404 for a path outside it or a link
POST   /api/chats/:id/messages            Chat { text }
POST   /api/chats/:id/answer              Answer the chat's question { itemId, answers }, press Chat about this { itemId, talk: true }, or talk it over { itemId, chat }
POST   /api/chats/:id/stop                Stop the chat's turn
POST   /api/chats/:id/read                The chat is in front of you: its new reply is read. Sends projectChat.updated only when it was unread
POST   /api/chats/:id/draft               Make it an idea, or Make it phases with { kind: "phases" }: start the draft turn
POST   /api/chats/:id/phases              Make it phases' Add { phases, waitsFor?, start? }: every phase an idea in one transaction, phase 1 waiting for waitsFor's cards and each later one for the one before; { cards }
DELETE /api/chats/:id/draft               Close the draft
DELETE /api/chats/:id                     Delete the chat; ideas made from it keep their copy
POST   /api/images                        Upload a pasted image { data } in base64 as a pending image; { id }. Its own 6 MB JSON parser, mounted before the global 1 MB one; 400 when data isn't base64, 413 over 3.75 MiB, 415 "Only PNG, JPEG, GIF and WebP images go in." for anything else, read from the bytes
GET    /api/images/:id                    The image's bytes with its media type, `X-Content-Type-Options: nosniff`, a sandbox CSP and `Cache-Control: private, max-age=31536000, immutable`, so it can't run as a page; 404 for an unknown id or one whose card or chat is gone, and with `Cache-Control: no-store` while its card is in the bin. No DELETE: a tray's ✕ only drops it from the box, and the sweep deletes it
GET    /api/lanes/:lane/history           A lane across all cards
GET    /api/projects/:id/rulebook        The project's rulebook from its base, read again first: { path, blob, groups, unread, changed }
PUT    /api/projects/:id/rulebook        Save { groups, seen, over? }: { kind: saved | same | moved }; 409 while a Save runs or git refuses
GET    /api/rules  · POST · PATCH         Planned: the shared rulebook and suggested rules
GET    /api/projects · POST               Projects in board order; POST { path, create? } adds one, and answers { missing } for a folder that doesn't exist
PUT    /api/projects/order                Reorder { projectIds }: the shown projects in their new order, fitted into their stored places with shared fillSlots so a hidden project keeps its own; 400 unless distinct strings; routed before the /projects/:id guard; answers every project, and sends one projects.reordered when the order changed
PATCH  /api/projects/:id                  Change its color, icon and Land by itself switch { color?, icon?, landByItself? }; notify is still accepted and stored, but nothing reads it
POST   /api/projects/:id/check            Run the trust probe again
GET    /api/projects/:id/removal          What removing it would delete: { cards, unlanded, chats }, counted without fetching
GET    /api/projects/:id/ideas            One project's ideas, oldest first, each with its text and the chat it came from: { project, ideas }
GET    /api/projects/:id/about            What the project is, for its page: { about }, the first paragraph of prose in docs/CONCEPT.md, CONCEPT.md or README.md of your checkout, whole sentences up to 300 characters; null when none has one
GET    /api/projects/:id/wait-options?for= The cards an idea may wait for: every project's cards not on main or being deleted, the project's own first and the rest in Home's order, in lane order then oldest first within one, without the idea, each with its project and loop (picking it would make the ideas wait for each other); the idea's saved cards stay once on main
DELETE /api/projects/:id                  Remove it: each card deleted for good, the binned ones too, then its chats, then the project; { left }
GET    /api/cards/:id/files?q=            A box's @ list: the best 15 matches for q, and how many more, in the card's worktree while it has one, else its project's main as last fetched: FileMatches { entries, more, from, projectName }. Names only what git doesn't ignore. 404 for a card being deleted, 400 for a q that isn't one string
GET    /api/cards/:id/commands            A box's / list: Claude Code's commands for the card's worktree, CommandList { commands }; empty while it has no worktree; 404 for a card being deleted
GET    /api/projects/:id/commands         The same for the project's checkout, where its chats run; 404 for a project being removed
GET    /api/cards/:id/readable-cards      The cards a box offers after /hive:read, ReadableCards { cards: [{ id, title, lane, at }] }: the card's project's others, Done included and the bin left out, newest first by when each landed or was dropped, else was made
GET    /api/projects/:id/readable-cards   The same for a project, every card of it
GET    /api/projects/:id/files?from=&q=   The same over the project's checkout (from=checkout, a project chat) or its main (from=base, an idea); 400 for any other from; 404 for a project being removed
GET    /api/folders?path=                 The folder names that complete a typed path, as whole field values
GET    /api/sizes                         What landed cards of each size took: `SizeStats { sizes: { size, cards, stayed, worked, waited, tokens }[] }`, from `Hive.sizeStats()`. Counts Done cards in every project that have a size and all their time recorded, under their final size. The times are those of the one counted card with the median stay (the lower middle on an even count), so they add up; tokens, as `cardTotals(tokensView(…)).tokens`, are their own median. Each Done card's figures are kept in memory (`sizeFigures`) and dropped when the card is deleted. Nothing is stored
GET    /api/stats                         What every role cost and what the check roles caught: `StatsView { weeks, cells, starts }`, one cell per project and week (Monday to Sunday, the hive's local time), from `Hive.stats()`. Worked out on every GET from the sessions, turns, `check` and `feedback` events, issues, amendments and Spec notes: no table, no cache, no event
GET    /api/usage                         Plan usage: every window and the tips, as last read, with `windowsLive` (the windows come from an `ok` read since the hive started) and a window's `stale` (a row only a full read over 30 minutes old had), the signed-in subscription (`account`: `{ id, name, plan }`, never an email), every other stored one (`others`, with its windows and `readAt`), `fixedFrom` on a test hive, and the limit hold with how many cards wait; starts no read
POST   /api/usage/refresh                 A quick read started after the press, waiting first for one in flight; answers once it's applied, a failed read's state included
DELETE /api/usage/subscriptions/:id       Forget a stored subscription; 404 "No such subscription."; 409 while the usage is fixed from a file, which the page lists instead
GET    /api/usage/history                 Usage history: the last 30 local days in the hive's time zone, by hour, day, project and weekday × hour, priced when read: `UsageHistory`; 404 when the hive runs without the history part
POST   /api/usage/retry-all               Retry all: the limit hold lifts, and every waiting card carries on; answers the usage as it now stands
GET    /api/next                          Next: the ideas that can start, ranked first, with each reason, the suggestions (`{ id, projectId, title, text, source }`), `rankedAt`, `ranking`, the line and `auto`; starts no ranking
POST   /api/next/rank                     Rank again: ranks now, even when nothing changed, and answers once it's done; 409 while a ranking runs, the plan's limit holds or a restart waits
PATCH  /api/next                          Auto mode on or off { auto }; 400 unless it's a boolean. On starts what it would start at once
POST   /api/next/suggestions/:id/add      Add: the suggestion becomes an idea in its project, with where it was found at the end of its text, and leaves the list; answers the view. 404 "That suggestion is gone: Next ranked again since."; 409 "A card of its project covers that work already." when a card of its project has its title, and the suggestion is dropped
POST   /api/next/suggestions/:id/decline  Decline: the suggestion leaves the list and joins the declined list the ranker is told about; starts no ranking; answers the view. 404 as Add
GET    /api/health                        Status and the app's version
GET    /api/settings                      The notification switches, sound and texts, whether a notification can reach you (on macOS looks for terminal-notifier afresh; `?check=1` reads it afresh on both systems, for Check again), and the system's sounds
PATCH  /api/settings                      Change any of the switches, the sound or the texts { notifications }
POST   /api/settings/test                 Send a test notification, whatever the switches say: { ok, doNotDisturb? } or { ok: false, message }
POST   /api/settings/sound                Play a system sound on the machine the hive runs on { sound }, a macOS sound or on Windows a sound event's file: { ok } or { ok: false, message }
POST   /api/presence                      The page is in front or not { tab, inFront }; saves the page's Origin for links
GET    /api/events?tab=                   SSE stream; with the page's tab id, the tab counts as present while it's open (never a phone's)
GET    /api/remote                        Remote access, desktop only: { on, address, problem, pairing, certificate, phones }
PATCH  /api/remote                        Turn it on or off { on }; off closes the Meshnet listener and signs out every phone
POST   /api/remote/check                  Read the Meshnet address now (Check again)
POST   /api/remote/pairing · DELETE       Open a pairing offer (refused while Meshnet isn't up), or cancel it
DELETE /api/remote/phones                 Sign out all phones: their rows go, and their open connections end
DELETE /api/remote/phones/:id             Sign out one phone: its row goes with its push subscription, and its open requests end; 404 when it's gone already
GET    /api/phone                         A paired phone's own settings: { publicKey, subscribed, notify, problem }; loopback gets 404
PATCH  /api/phone                         The phone's switches, app and permission { notify?, app?, permission? }; notify.projects is accepted and stored, but nothing reads it
PUT    /api/phone/push · DELETE           Store or drop its push subscription (refused unless a push service the hive sends to)
POST   /api/phone/test                    One test push to this phone
GET    /api/pair                          On Meshnet { remote: true, paired, signedOut, expired?, mockupKey? }; on loopback { remote: false, … }
POST   /api/pair                          Pair this phone { code } or { passphrase }, from the Meshnet listener only: sets its cookie
GET    /api/m/:key/chats/:id/files/<path> A file of a chat's scratch folder under a paired phone's key, as the chat's own route serves it
GET    /api/m/:key/cards/:id/mockup/<path> A file of the card's mockup folder under a paired phone's key, as the mockup route serves it
GET    /api/m/:key/cards/:id/result/<path> A file of the card's result under a paired phone's key, as the result route serves it
GET    /hive-ca.crt                       On the Meshnet address only, over http or https: the hive's CA certificate, for a phone to install
GET    /api/restart                       Restart and update: the update, the restart's state and the held turns; `?check=1` fetches first
POST   /api/restart                       Start Restart and update, or answer 409 with why it can't
POST   /api/restart/now                   Restart now, without waiting for the running turns
DELETE /api/restart                       Cancel the restart; while idle, closes a failed check's panel
DELETE /api/restart/last                  Close Home's restart line
GET    /api/machine                       The computer's newest CPU and memory sample, its memory's size, the phone on adb in words, how it's connected (`phoneLinks`), and every device by name (`devices`): `MachineStatus`, on a paired phone too, with no serial
GET    /api/machine/history               The last hour of samples, one every 5 s, and when the log began: `MachineHistory`
GET    /api/adb                           The phone on adb, for the header's adb item: the watcher's held `AdbStatus`; starts nothing; without a watcher `{ found: false, settled: true, devices: [], error: null }`
```

**Pasted images go through the guard like every other route.** It runs before any body is read, so a phone that isn't paired gets its 401 before the upload. The body is JSON, so the JSON-only rule needs no exception. An id is a uuid the server made and has a row, so no name from a client reaches the disk.

A project chat's files are served as a mockup's are (`routes/sandboxed.ts`), so a page there runs in an opaque origin too, and the guard lets its `Origin: null` reads through for that route alone (`docs/changelog/2026-12-24-a-project-chat-makes-files-in-its-own-folder.md`).

The mockup route and the result route are the first exceptions to the local-only guard: a sandboxed mockup page, or a sandboxed prepared `.html` output, runs in an opaque origin, so its own module scripts, fonts and `fetch()` calls arrive with `Origin: null`. Only `GET` and `HEAD` of a mockup file or a result file are let through with it, and only those routes send `Access-Control-Allow-Origin: *`. The result route serves only the paths in `Hive.resultPaths` (the card's stored `prepared` paths and a Goes to file), resolved inside the worktree, so another page can't read the card's git-ignored local files through it. Every other route still refuses any Origin that isn't the hive's own, and on loopback any API request whose `Sec-Fetch-Site` is `cross-site` or `same-site`, since another site's image or redirect carries no Origin. Over Meshnet the same holds for the keyed routes, `/api/m/<key>/cards/:id/mockup/…` and `/api/m/<key>/cards/:id/result/…`: the sandboxed page's own files are cross-site requests that never carry the phone's `SameSite=Strict` cookie, so the phone's key in the path lets them through, and `mockupHref` builds that path once the page knows the key.

A paired phone whose last use was 90 days ago or more has expired: its cookie gets 401 `{ paired: false, expired: true }`, `GET /api/pair` says the same, and its mockup key opens nothing (`docs/changelog/2026-12-23-unused-phones-expire.md`). Only the cookie's right secret learns that.

`/api/remote*` and `/api/adb*` are the desktop's alone: the guard answers 403 to every request from the Meshnet listener, paired or not, before any cookie is read, and the routes refuse a remote request too. For `/api/adb*` the words are "The phone's adb status is on your desktop.", so no serial reaches a phone; `/api/machine` gives a phone `adbLabel`'s words, `phoneLinks`, and each device's name through `adbNamed`, which puts "Phone · USB" where a device gives no name.

`/api/restart*` answers a paired phone too, over https with its cookie, like every other route; an unpaired one gets 401. Its answers, its refusals and its event stream go through `restart/phoneView.ts`, which leaves the computer's paths out: a failed check's output, git's own words, a rollback's output, the helper's log and the commands that start the hive by hand. A phone's `DELETE /api/restart` cancels a restart under way, and leaves a failed check for the computer to close (`docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md`).
