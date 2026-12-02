# Install the phone view as an Android app, with notifications

The phone view over Meshnet (`docs/specs/2026-12-01-mobile-view-over-meshnet.md`) only runs in a Chrome tab, and the
hive's notifications only reach the desktop. This makes the phone view an installable web app (a PWA): a manifest, the
hive's icons and a small service worker, served on the Meshnet address only, so Chrome offers to install it and the
desktop stays as it is. The installed app turns notifications on with a button. From then on the hive sends each new
wait the phone's own switches allow through the phone browser's push service (Web Push, which Google relays but can't
read), plus a silent status line in the shade: Idle, or "2 working · 1 needs you". The look is the approved mockup
(version A: the phone's switches live on the phone).

## Outcome

**What you get:**

- On a paired Android phone, Chrome offers to install Claude Hive (and ☰ › **Install as an app** offers it again). The
  installed app has the hive's icon, opens full screen on Home, and stays paired.
- **Turn on notifications**, on Home's offer and in the phone's Settings, makes Android ask once. Then each new wait the
  phone's own switches allow (which kinds, which projects) arrives as a notification in the desktop's words, with the
  app closed and the screen off, and a tap opens its card or chat. While the desktop's page is in front and its Stay
  quiet is on, the phone holds a wait back, and sends it once the page isn't in front or after 5 minutes.
- A silent status notification in the shade, "Idle" or "2 working · 1 needs you", updated as it changes. A tap opens
  Home.
- With Meshnet off, the app opens within a few seconds on "Can't reach the hive" with **Try again**, never a browser
  error page. The
  desktop's Remote access panel says, for each phone, whether it's installed and whether its notifications are on.
  Sign out all phones, or turning Remote access off, stops them.

**How to verify:**

On a real Android phone that already trusts the hive and is paired, with the hive started by `npm start`:

- Open the https address in Chrome: Chrome offers to install. Install it, close Chrome, and open Claude Hive from the
  home screen. It opens on Home with no address bar and no Pair page, and the desktop's panel shows the phone as
  Installed.
- Press Turn on notifications and Allow. Close the app and lock the phone. On the desktop, start an idea, then put
  another window in front of the hive's page: once the product owner's first turn ends, the phone shows "<project>",
  then the card's title and its Home line. A tap opens the card in the app. The desktop's panel says Notifications on.
- In the phone's Settings, turn one project off, then make a card of that project wait: the desktop notifies and the
  phone doesn't. Keep the desktop's page in front with Stay quiet on, and make another card wait: neither notifies.
  Put another window in front: the phone notifies within seconds.
- The status line reads as Home does ("1 working · 1 needs you"), changes with no sound, comes back after a swipe at
  the next change, and opens Home. Turn Meshnet off on the phone and open the app: within about 8 s, "Can't reach the
  hive" with Try again. Turn it on again and press Try again: Home. Press Sign out all phones on the desktop: the status line says
  "Signed out on your desktop", and no more notifications arrive.

## Key decisions

- **Web Push through the phone browser's push service** (new). The hive sends each notification to the push service the
  phone's browser names (Google's FCM for Chrome), which delivers it even to a closed app. Every message is encrypted
  for the phone's own keys (RFC 8291), so Google sees only that a message went, when, and roughly how large. The
  desktop only makes outgoing https requests, and the phone still reaches the hive only over Meshnet. Chosen in Refine
  over notifications only while the app is open, which Android puts to sleep within minutes.
- **Web Push written on `node:crypto`, with no new dependency** (new). VAPID's ES256 token and RFC 8291's `aes128gcm`
  encryption are ECDH, HKDF and AES-GCM, which Node has. `notifications/webPush.ts` is checked against RFC 8291's
  worked example, as `remote/tls.ts` encodes certificates by hand rather than add a package.
- **The hive sends only to known push services** (new). A phone hands the hive its endpoint URL, so a request the hive
  sends there must not reach your own network. A subscription is refused unless its endpoint is https on port 443 at
  `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com` or a host ending
  `.notify.windows.com`. The POST refuses redirects.
- **The signing key lives in its own locked file** (reuses). The VAPID key pair is kept in `~/.claude-hive/remote-push.json`,
  mode 0600, beside `remote-ca.json` and written the same way: made only when missing, written beside itself and moved
  into place, never replaced when it can't be read. A new key would void every phone's subscription.
- **A phone's switches live on its own row, and are set on the phone** (extends). `phones` gains `push` (the
  subscription), `notify` (its switches), `app` and `permission` (what the phone last reported). They're set through
  `/api/phone`, which sits behind the guard's cookie check like every other phone request. Loopback gets 404. Deleting
  the row (sign out, Remote access off) deletes the subscription with it. Version B, switches on the desktop, was
  rejected at Mockup.
- **The Notifier delivers each wait to the desktop and to each phone** (extends). The seen set, the 3 s settle and the
  startup seeding stay shared, so a wait is still one notification per target. A phone is gated by its own switches and
  by the desktop's Stay quiet, never by the desktop's other switches or `Project.notify`. A wait Stay quiet stops for a
  phone is held back and sent later, where the desktop drops it for good, so walking away from the page in front
  doesn't cost the phone its notifications.
- **The manifest and the service worker exist only on the Meshnet origin** (new). The gate adds the manifest link and
  registers `/sw.js` only once a phone is paired over https. On localhost nothing loads them, so desktop Chrome never
  offers to install the hive. The worker shows pushes, opens what a tap names, and keeps the app's shell for when the
  hive can't be reached. It never caches `/api`.
- **Installing keeps the cookie** (reuses). The installed app runs in Chrome's profile and sends the same
  `hive_phone_<port>` cookie, so there's no new pairing and no new credential.

## Goals

- Know, away from the desk, when a card needs you, without opening anything.
- Open the hive from the home screen like an app.
- Send nothing a push service can read, and let the phone in only as today.

## Non-goals

- Everything the brief puts out of scope: iPhone (nothing stops it, but it isn't built or tested for), a Play Store or
  native app, laying out the card page, Board and chats for a phone, offline cards or answers, changes to pairing or
  the certificate, a badge count, sharing into New idea, buttons in a notification, and withdrawing a wait's
  notification once it ends.
- Hiding what a notification says on the lock screen. Android's own setting does that.
- A status that knows the desktop is asleep. It shows the last state the hive sent, and Android shows when it came.
- A new Meshnet address. It's a new origin to Chrome, so the app is installed, and notifications turned on, again.

## Design

### Web Push in the hive

`notifications/webPush.ts` holds the key file, the token, the encryption and the send:

- **Keys:** an ECDSA P-256 pair in `remote-push.json`, made at startup when the file is missing. A file that can't be
  read leaves phones' notifications off, with why as every phone's `problem`.
- **Token:** a VAPID JWT (ES256, `aud` the endpoint's origin, `exp` 12 h ahead, `sub` the fixed `mailto:hive@invalid`,
  never your address), sent as `Authorization: vapid t=<jwt>, k=<public key>`.
- **Message:** a fresh ECDH key and a 16-byte salt per message, a single `aes128gcm` record, plaintext at most 3 KB.
  The text is cut to fit. Headers: `TTL` 86 400, `Urgency: high` for a wait (so Android's doze lets it through),
  `normal` for the status, and `Topic: hive-status` on the status, so the push service keeps only the latest one for a
  phone that's offline.
- **Send:** `fetch` with `redirect: "error"` and a 10 s timeout. A 404 or 410 means the subscription is gone: its
  `push` is cleared and `remote.updated` sent. Any other failure is logged and kept as the phone's `pushError`, for
  example "Google's push service refused the last notification (403).", and the wait isn't sent again. The next push
  that goes through clears it.

### The phone's row and routes

New `phones` columns, added on open as `ADDED_COLUMNS` adds others: `push` (JSON `{ endpoint, p256dh, auth }` or null),
`notify` (JSON `{ enabled, kinds, projects, status }`, where a missing key reads as on), `app` (`installed` /
`browser` / null), `permission` (`default` / `granted` / `denied` / null) and `push_error` (why the last push to it
was refused, or null).

The guard already checks a phone's cookie. It now also records the phone on the request in a module-private
`WeakMap`, as `isRemote` does with its `WeakSet`, and `phoneOf(req)` reads it. Every `/api/phone` route answers 404
"Only a paired phone has these." when it's null.

| Route | What it does |
| --- | --- |
| `GET /api/phone` | `PhoneSettings`: `publicKey`, `subscribed` (the hive holds a subscription for this phone), `notify`, `problem` (the key file's problem, else the phone's `pushError`, else null) |
| `PATCH /api/phone` | `{ notify?, app?, permission? }`. `notify` takes any of `enabled`, `kinds`, `projects` (existing project ids) and `status`, as booleans, and refuses the rest with 400, as `applyPatch` does. Sends `remote.updated` when something changed |
| `PUT /api/phone/push` · `DELETE` | Store the subscription (refused with 400 "That push service isn't one the hive sends to." off the allowlist), or drop it |
| `POST /api/phone/test` | One push: the saved texts filled with `NOTIFY_EXAMPLES[0]`, as the desktop's test, opening Settings |

`RemotePhone` gains `app` and `notifications` (`not-asked`, `blocked`, `on` or `off`), worked out from the row:
`blocked` when `permission` is `denied`, `on` / `off` with a subscription by `notify.enabled`, else `not-asked`.

### Delivering to phones

`PhoneNotifier` (`notifications/phones.ts`) is given to the `Notifier`. In `deliver(wait)`, after the desktop's own
gate and send, whatever they decided, each phone is gated in turn. The phone needs a `push` and `notify.enabled`, the
wait's kind and project must be on for it. A wait one of those stops is silenced for that phone for good, as on the
desktop. Phones never count as in front.

**Held back by Stay quiet.** When the desktop's `quietInFront` holds while `presence.anyInFront()`, the wait isn't
dropped for the phone. `PhoneNotifier` keeps it, per phone, in memory, and sends it once no tab is in front any more,
or once it has been held 5 minutes and still waits. "In front" is only a visible, focused tab, so a page left in front
by someone who walked away would otherwise keep the phone quiet for good. Each `check()` drops a held wait that has
ended, and sends nothing for it. When a held wait goes out, the phone's own switches are read again. `Presence` tells
the Notifier when its last tab in front leaves the front or closes, so a held wait goes out within the settle delay,
and a timer covers the 5 minutes. A restart forgets held waits, as the startup seeding forgets what was already
waiting.

The payload is JSON: `{ type: "wait", title, body, path, tag, status? }`. `title` is the filled title. `body` is the
filled subtitle and message on two lines, either left out when empty. `path` and `tag` are the wait's own `path` and
`group`. The sounds and the desktop's sender aren't involved.

### The status notification

On every `check()`, the Notifier works out the status: **needs you** is Home's count (`forYou().items`, every project),
and **working** is the cards outside Ideas and Done with no Home entry, as `PhoneHome`'s Working counts them. The text
is "Idle", "2 working", "1 needs you", "2 need you" or "2 working · 1 needs you". It counts every project, as the
approved mockup does, whatever the phone's project switches say.

For each phone with `notify.status` and `notify.enabled` on, a text that differs from the last one it was sent goes out
once it has held for the settle delay, and at most once every 30 s. Whatever is latest goes at the end. For such a
phone a wait's push also carries the status as `status`, so the line changes with it. A phone whose status switch is
off gets no `status` in a wait's push, so the worker never brings the line back. The status keeps updating while the desktop's page is
in front, since it makes no sound. After a restart, each phone gets the status once.

On sign-out (`RemoteAccess.signOutAll` and `setOn(false)`), the rows about to go are handed to `PhoneNotifier.signedOut`
first. It sends each phone with the status on one last status push, "Signed out on your desktop". Then the rows go,
subscriptions included.

### The app on the phone

**Files** in `packages/frontend/public/`, served as static files like `favicon.svg`. The guard already passes them
without a cookie:

- `manifest.webmanifest`: `name` and `short_name` "Claude Hive", `id`, `start_url` and `scope` `/`, `display`
  `standalone`, `background_color` the light page ground, and the icons. Its colours are fixed raw values, like
  `favicon.svg`'s, since a manifest doesn't know the theme.
- The icons: `hive-icon-192.png` and `hive-icon-512.png`, `hive-icon-maskable-512.png` (the cells inside Android's safe
  zone, on the tile's ground), and `hive-badge-96.png` (the three cells in white on transparent, for the status bar).
  They're rendered once from `favicon.svg`, as `hive-icon.png` was, and committed. There's no build step.
- `sw.js`, plain JavaScript and not bundled, so its URL stays `/sw.js`:
  - **`push`** shows the payload with `showNotification(title, { body, tag, data: { path }, icon, badge })`, with
    `renotify` for a wait and `silent` for the status (tag `hive-status`). A wait's `status` also replaces the status
    notification. A push it can't read still shows "Claude Hive · Open the hive to see what changed", since Chrome
    requires a notification for every push.
  - **`notificationclick`** focuses an open window of the app and posts `{ open: path }` to it, which the app routes in
    place, or opens `path` in a new one.
  - **`fetch`** answers navigations to paths outside `/api` and `/hive-ca.crt` network first. So a mockup opened from
    Home and the certificate download pass untouched. It keeps an answer only when it's a 200 in HTML: that
    `index.html` under `/`, and the `/assets/` files it names, dropping any others. When the network fails, or hasn't
    answered within 4 s, it answers with the kept `index.html`. `/assets/` reads come from the cache first, since their
    names are hashed. Every other request, `/api` included, passes untouched.
  - **`pushsubscriptionchange`** subscribes again and `PUT`s the new subscription. The worker's fetch carries the
    cookie, since it's the same origin.

**`components/phoneApp.ts`**, run by `PhoneGate` once a phone is paired over https:

- It adds `<link rel="manifest">` and registers `/sw.js`. It reports `{ app, permission }` with `PATCH /api/phone`:
  `installed` while `display-mode: standalone` matches, else `browser`, and `Notification.permission`. It reports again
  on `appinstalled`.
- It keeps Chrome's `beforeinstallprompt` event without cancelling it, so Chrome's own offer still shows. While the
  event is held and the page isn't installed, ☰'s phone section has **Install as an app**, "Its own icon, full screen,
  and notifications", which calls the event's `prompt()`. Like the rest of that section it shows below 40rem only. A
  phone held sideways installs from Chrome's own menu.
- It sets `<meta name="theme-color">` from the `--color-page` token, read as a canvas reads its tokens and again when
  the theme changes, so the status bar takes the page's ground.
- Every API it touches is feature-detected, as the rest of the phone's way in is.

**Turning notifications on:** the hive's `subscribed` from `GET /api/phone` decides every screen state, never the
browser's own `pushManager.getSubscription()`. After a sign-out and a new pairing, a 404 or 410, or a
`pushsubscriptionchange` whose `PUT` failed, the browser may still hold a subscription the hive doesn't. Subscribing
always takes a press on **Turn on notifications**, never a page load. The press calls `Notification.requestPermission()`
(Android asks only here, and not at all when it's already granted). When granted, it unsubscribes a browser
subscription made for another key, so a new `remote-push.json` doesn't make `subscribe()` throw. Then it calls
`pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })` and `PUT /api/phone/push`. Pairing
again starts with no subscription, so after a sign-out the offer asks for the press again.

**Can't reach the hive:** `CantReach` gains **Try again**, which reads `GET /api/pair` again, as the gate does when the
page comes back to the front. The gate's first read and Try again give up after 4 s, the worker's limit. With Meshnet
off a connection to the Meshnet address usually isn't refused but hangs. With the kept shell, an app opened without
Meshnet boots within the 4 s, its first read gives up after 4 s more, and it shows this line: about 8 s in all, with
the screen blank until then.

### The phone's screens

As the mockup shows, and on a remote page only (`useRemote()`). Settings and ☰'s Settings note change at any width.
Home's offer shows where `PhoneHome` does, under 40rem, so a phone held sideways gets the desktop's Home without it, and
☰'s Install as an app shows in ☰'s phone section, under 40rem too:

- **Home** (`PhoneHome`), in the installed app only. While `Notification.permission` is `default`, or `granted` while
  the hive's `subscribed` is false, an offer heads the list: "Notifications on this phone", "Get a notification when a
  card needs you, even with the app closed.", **Turn on notifications** and **Not now**. Not now hides it, kept in this browser as
  `hive.notifyOffer`. When permission is `denied`, a warning takes its place: "Android blocks notifications from Claude
  Hive", "Allow them in Android's Settings › Apps › Claude Hive › Notifications. Android won't ask again from here."
  After Allow, the offer becomes the line "✓ Notifications are on for this phone." until you leave Home. The mockup's
  toast isn't built: the app has no toast.
- **Settings** keeps Theme and the Remote access line, and puts the phone's panels in place of the desktop's
  notification panels. The sub-line reads "How the hive looks, and this phone's notifications."
  - **Notifications on this phone** shows one of three states. Not asked: "Off. Android asks you once, when you turn
    them on." with Turn on notifications. Blocked: the fix path, with **Check again**, which reads the permission again.
    On: the switch "Send notifications to this phone", "✓ Android lets the hive notify this phone.", **Send a test
    notification**, and the mockup's two notes (Google's push service, encrypted, in the desktop's words; the desktop's
    Stay quiet). The Stay quiet note ends "…this phone stays quiet too, and gets what it held back once the page isn't
    in front, or after 5 minutes." While `GET /api/phone` has a `problem`, the panel takes the warning tone and shows it, in any state.
    Turn on notifications is greyed then, with the problem as its reason. Send a test notification stays, so you can
    see whether the next push goes through.
  - **What to notify about** has the six kinds, with the desktop's labels and descriptions. **Projects** has each
    project with its dot. **In the notification shade** has "Keep the hive's state in the shade". They're greyed while
    notifications aren't on.
  - Turning Send or the status off closes the status notification at once, through the worker's `getNotifications`.
- **☰** on a remote page: Settings' note reads "Theme and this phone's notifications".

### Desktop Settings

- **Remote access:** each phone row adds two chips: "Installed" or "In Chrome" (none before the phone has reported),
  and "Notifications on", "Notifications off", "Notifications not turned on" or, in the warning tone, "Android blocks
  notifications". Under them: "Its notifications are set on the phone." A note under the list: "Notifications reach a
  phone through Google's push service, encrypted so Google can't read them. The phone still reaches the hive only over
  Meshnet." The sign-out question adds ", and gets no more notifications", and the last line adds ", and stops their
  notifications".
- **Stay quiet** gains the description "Paired phones stay quiet too while it's in front of you here, and get what they
  held back once it isn't, or after 5 minutes."
- **What a notification says** gains: "Paired phones use these texts too: the title is Android's title, and the
  subtitle and the message are its text."

### Docs

- **`ARCHITECTURE.md`:** the Notifier row (phones, Web Push, the status), the Remote access row (the manifest and the
  worker), the `/api/phone` routes, the `Phone` table's columns, `remote-push.json` in the runtime data, and the Tech
  Stack's Notifications and Hosting lines (outgoing requests to the push services).
- **`CONCEPT.md`:** what reaches you also reaches a paired phone that turned notifications on; Out of scope's other
  devices line; Settings on a phone.
- **`DESIGN-PRINCIPLES.md`:** Phone width says the manifest and worker load only on Meshnet, and the offer asks only on
  a press. The icon-files rule lists the new PNGs and the manifest.
- **Changelog:** `docs/changelog/2026-12-02-phone-app-and-push-notifications.md`.

## Open questions

- **Q:** Does Chrome make a real installed app (a WebAPK) for `https://<meshnet-ip>:<port>` under the hive's own CA,
  or only a home-screen shortcut? This can't be checked without a phone. **Default:** build as if it does. With a
  shortcut everything above still works, but Android files the notifications under Chrome, and the blocked line's path
  names Claude Hive where it should name Chrome. The build's phone check says which, and the line changes if needed.
- **Q:** At most one status-only push every 30 s: right? **Default:** yes. Pushes stay few, and a wait's push carries
  the status anyway.
- **Q:** Sign-out sends one last status push, "Signed out on your desktop": wanted? **Default:** yes. Otherwise the
  shade keeps saying "2 working" for good.
- **Q:** Should the blocked warning on Home have its own Not now? **Default:** no, as the mockup shows. It goes once
  Android allows notifications, and Settings says the same.
- **Q:** Which push services? **Default:** FCM, Mozilla's, Apple's and Windows', so Firefox or a later iPhone isn't
  refused for nothing. Only Android Chrome is tested.

## Alternatives considered

- **Notifications only while the app is open.** Nothing leaves the desktop, but Android puts a closed app to sleep
  within minutes, so they'd rarely arrive. Rejected in Refine, after the security talk.
- **The `web-push` package.** It's mature, but it brings several transitive packages for what `node:crypto` already
  does, and RFC 8291's worked example makes hand-written code checkable. The repo did the same for certificates.
- **The phone's switches in the desktop's Settings** (mockup version B). Rejected at Mockup.
- **The manifest link in `index.html` for every page.** Desktop Chrome would then offer to install the hive on
  localhost.
- **A separate `offline.html`.** It would need its own copy of the look outside `tokens.css`. Keeping the app's own
  shell reuses the gate's line.
- **A phone drops a wait Stay quiet stopped, as the desktop does.** Rejected in the review: a page left in front by
  someone who walked away would keep the phone quiet for good.
- **The phone ignores Stay quiet.** Rejected in the review. You chose in Refine that the phone follows it.
- **A Stay quiet switch of the phone's own.** Rejected in the review: holding waits back and sending them later keeps
  one switch.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead, 2 chunks in parallel, then an adversarial review.** The lead builds the backend:
  `notifications/webPush.ts`, `notifications/phones.ts`, the Notifier hook, the `phones` columns, `phoneOf` in `security.ts`, the `/api/phone` routes and the shared types, settling
  `PhoneSettings` and the payload. Then, in parallel: one chunk does the PWA shell (`public/` manifest, icons and
  `sw.js`, `components/phoneApp.ts`, `CantReach`'s Try again, ☰'s Install as an app). The other does the screens (the
  Home offer, the phone's Settings panels, the desktop's chips and notes). Last, a fresh agent attacks the push path:
  the endpoint allowlist, the key file, sign-out stopping pushes, a phone reaching another phone's row.
- **Opus 5.5 lead, Sonnet 5.5 for both chunks, Fable 5.2 for the review, Haiku 5.5 for the docs and changelog.** The
  crypto and the gate carry the risk. The chunks transcribe a settled API and the mockup. Real-phone checks are left to
  you in Try it.

## Amendments

- 2026-12-02: ☰'s Install as an app shows in ☰'s phone section, below 40rem only, and "at any width" now names Settings and ☰'s Settings note. The Design said both; the build follows the phone section, and a phone held sideways installs from Chrome's own menu.
- 2026-12-02: How to verify's Meshnet-off check says "within about 8 s", and Can't reach the hive says the 4 s waits add up to about 8 s, with the screen blank until then. You chose to keep it as built: the Design's worker wait and first-read wait add up to 8 s, and the check's "about 4 s" was a slip.
