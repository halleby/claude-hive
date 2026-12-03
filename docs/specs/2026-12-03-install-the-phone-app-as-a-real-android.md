# Install the phone app as a real Android app

On the paired Android phone, Chrome installed the hive as a home-screen shortcut, not as a real app (a WebAPK). So
Android files the hive's notifications under Chrome. While the app is open, Chrome also adds its own notification:
"Claude Hive · Tap to copy the URL for this app". On some phones, mainly Samsung's, Chrome may show that for any
full-screen web app, a real one included. Nothing in the hive's code or certificate rules out a real app, but Chrome
falls back to a shortcut for reasons only the phone can show. So this card makes the phone tell which one it has, with
Chrome's `getInstalledRelatedApps()`, and fits every text to it. The phone's Settings says whether the hive is a real
app, a Chrome shortcut or a Chrome tab. It explains Chrome's notification in either kind of app window. On a shortcut it
offers steps to try for a real app, and the blocked-notifications hint names the right settings path. The reinstall in
Try it then settles whether a real app works at the Meshnet address, and the build is right either way.

## Outcome

**What you get:**

- The phone's Settings has a panel that says what the hive is on this phone: **installed as an app**, **a Chrome
  shortcut**, or **open in Chrome**. The desktop's Remote access panel says the same for each phone: Installed, Chrome
  shortcut or In Chrome.
- In an app window, as a real app or a shortcut, that panel says Chrome sends the "Tap to copy the URL for this app"
  notification, not the hive, and how to hide it. On a shortcut it also offers steps to try for a real app instead, with
  **Copy the address**. It says plainly that Chrome or Google may refuse a real app for this address.
- The "notifications blocked" hint, on Home and in Settings, names the right path. For a real app that is Android's
  Settings › Apps › Claude Hive › Notifications. For a shortcut or a tab it is Chrome's site settings, then Chrome's own
  switch in Android.
- When Chrome and Google make a real app for the Meshnet address: Claude Hive is listed in Android's Settings › Apps,
  and its notifications say Claude Hive on their top line.

**How to verify:**

On your Android phone, with the hive as it is installed today:

- Open the app, then ☰ › Settings. The new panel says "Claude Hive is a Chrome shortcut, not an app", and the desktop's
  Remote access panel shows "Chrome shortcut" for the phone.
- Follow the panel's steps. Remove the shortcut, open the copied address in Chrome, use ⋮ › Install app, and wait for
  Chrome to finish. Then open Claude Hive from the home screen. The panel says "installed as an app" or still "a Chrome
  shortcut". Android's Settings › Apps lists Claude Hive exactly when the panel says installed. If it's still a
  shortcut, the desktop's line for the phone promises no app.
- If it's an app: turn notifications on if Home offers it, close the app, and make a card wait on the desktop. The
  notification's top line says Claude Hive.
- Whichever you got: with the app open, if the shade shows "Tap to copy the URL for this app", hide it as the panel
  says. It stays hidden the next time you open the app. Then make a card wait: the hive's notification still arrives.
- Block the hive's notifications where the panel's kind keeps them, and reopen Settings. The hint's path leads to the
  switch that unblocks them.

## Key decisions

- **The phone tells a real app from a shortcut with `getInstalledRelatedApps()`** (new). The manifest names itself in
  `related_applications` (`platform: "webapp"`). Chrome on Android lists that entry only while a real app (a WebAPK) for
  it is installed, and never for a shortcut. `display-mode: standalone`, the only signal the hive reads today, matches
  both.
- **Every text follows what the phone is, so one build is right either way** (new). Neither the code nor the desktop can
  show why Chrome made a shortcut (see Design). The reinstall in Try it settles it, so the build carries both sets of
  texts and needs no amendment whichever way it goes. The shortcut texts stay true after a failed reinstall too: they
  offer the steps as something to try, never as a promise. The detection also lasts beyond this phone: a second phone,
  or a new Meshnet address, means another install.
- **Chrome's copy-the-URL notification is explained in any app window** (new). On some phones Chrome may show it for a
  real app too, so the texts never blame the shortcut for it. Both the app and the shortcut states say it's Chrome's
  and how to hide it.
- **`PhoneApp` gains `shortcut`** (extends). `installed` now means a real app, `shortcut` a standalone page with no
  real app, and `browser` a tab. The phone already reports `app` at every start, so a row stored as `installed` before
  this card corrects itself the next time the app opens.
- **The guidance lives in a new panel in the phone's Settings** (extends). It sits after the Remote access line, on a
  remote page at any width, as the phone's notification panels do. Home keeps only its offer and its blocked warning.
- **Every line that names Android follows the kind** (extends). `BLOCKED_FIX` in `settings/PhoneNotifications.tsx`
  becomes a function of the kind and the page's origin, shared by Home's warning and Settings' blocked state. The
  panel's not-asked and on lines, and the desktop's blocked chip, name Chrome for a shortcut or a tab too.
- **No change to the address, port or certificate** (reuses). Chrome's own WebAPK check accepts an IP address and any
  port, and the certificate already passes Chrome's install check. A public name or certificate stays out of scope, as
  the brief says.

## Goals

- Find out why the hive became a shortcut, and give a real app every chance the hive can give it.
- Make every hint on the phone true for what the phone actually has.
- Explain Chrome's extra notification wherever it can show.

## Non-goals

- Everything the brief puts out of scope: a public domain name or certificate, the status line's words, icon and
  timing, the desktop's notifications, and iPhone.
- Removing Chrome's notification ourselves. Chrome sends it, and only Android's settings can turn it off.
- Serving the phone on another port. See Alternatives considered.

## Design

### Why Chrome made a shortcut

Chrome makes a real app by sending the manifest and icons to Google's WebAPK server. The server returns a signed APK,
and Play installs it. Chrome makes a shortcut instead in three cases:

1. **You chose it.** ⋮ › Add to home screen offers Install and Create shortcut. The phone-app card's check said only
   "Install it", so it isn't known which one was pressed.
2. **The phone can't install a WebAPK.** Chrome finds no Play Store it can install through.
3. **Google's server or Play refused or failed.** Chrome then makes a shortcut and doesn't say so.

What the code rules out:

- **The certificate.** Chrome offered to install the page (`beforeinstallprompt` fired). It does that only for a page
  it treats as securely served, so the user-installed CA is trusted.
- **The manifest.** Chrome's own WebAPK check (`AreWebManifestUrlsWebApkCompatible`) refuses only URLs that carry a
  user name or password. `manifest.webmanifest` has none. It also has PNG icons at 192 and 512, a maskable icon,
  `standalone` and a worker with a fetch handler.
- **The IP address and the port** pass the same check.

What's left is case 1, 2 or 3, and nothing on the desktop can tell them apart. One public report bears on case 3. In
2018 a Chromium developer said WebAPKs can't be made for URLs the internet can't reach, and in the same thread a site on
a home network got one. A careful reinstall in Try it settles it. If it gives a real app, the cause was case 1. If it
still gives a shortcut, Chrome or Google won't make a real app for this address, and the card lands with the shortcut
texts (see Open questions).

### Telling which one the phone has

`manifest.webmanifest` gains
`"related_applications": [{ "platform": "webapp", "url": "/manifest.webmanifest" }]`, with no
`prefer_related_applications`, so installability doesn't change. Chrome resolves the url against the manifest's own
address.

`components/phoneApp.ts` gains `appKind()` and `useAppKind()`, which return `app`, `shortcut` or `tab`:

- `app` when `navigator.getInstalledRelatedApps()` lists an entry whose `platform` is `webapp`, wherever the page runs.
- `shortcut` when the page is standalone and nothing is listed.
- `tab` otherwise.
- Where the API is missing or throws, a standalone page counts as a shortcut and any other page as a tab. Only a listed
  real app can be told apart.

The hook reads it again when the page comes back to the front, so a reinstall shows without a reload. Until the first
answer, the panel shows nothing.

`report()` sends `app` as `installed`, `shortcut` or `browser` from the same answer. The type is `PhoneApp` in
`shared/src/phone.ts`, and `phones.ts` and `db/index.ts` accept the new value as they accept the other two. On
`appinstalled` it reports what `appKind()` gives, with no special case. Chrome fires the event when you accept its
install dialog, before Google has built the app, so the page is still a tab with nothing listed and stays `browser`.
It also reports whenever the hook's re-read finds a kind that differs from the last one reported. So the first start
from the home screen reports `installed` or `shortcut`.

### The phone's Settings

A new panel after the Remote access line, on a remote page only (`useRemote()`). Its title and text depend on the kind:

Both app states carry the same note about Chrome's notification, since some phones show it for a real app too: "While
the app is open, Chrome may add a notification of its own: “Tap to copy the URL for this app”. It's Chrome's, not the
hive's. To hide it, touch and hold it in the shade, tap the gear, and turn off just that kind."

- **app:** "Claude Hive is installed as an app". "Android lists it in Settings › Apps, and its notifications say Claude
  Hive." In a tab it adds "You're in a Chrome tab now: open Claude Hive from your home screen." Then the note.
- **shortcut:** "Claude Hive is a Chrome shortcut, not an app". Its text reads:
  - "Chrome put the hive on your home screen as a shortcut, so Android files the hive's notifications under Chrome."
  - The note, with one more line: "Leave Chrome's Sites notifications on, since the hive's own come through them."
  - Then **Try installing it as an app**, with "Chrome makes a real app only when Google builds one for this address,
    and it may not." and numbered steps:
    1. Touch and hold Claude Hive on the home screen, and remove it. The pairing stays, since it lives in Chrome.
    2. In Chrome, open `<origin>`, with **Copy the address** beside it.
    3. Tap ⋮ › Install app, or ⋮ › Add to home screen › Install. Not Create shortcut.
    4. Wait for Chrome to say Claude Hive is installed. Google builds the app, so the phone needs the internet for this.
    5. Open Claude Hive from the home screen. This panel then says which one you got. If it's still a shortcut, Chrome
       or Google wouldn't make an app for this address, and the shortcut keeps working as it does now.
- **tab** with no app: "Claude Hive is open in Chrome". "Install it as an app with ☰ › Install as an app, or Chrome's
  ⋮ › Install app. Add to home screen › Create shortcut makes only a shortcut."

**Copy the address** guards `navigator.clipboard`, as the phone's way in does. Where copying fails, the address stays
on screen to type.

### The blocked hint

`blockedFix(kind, origin)` and `blockedTitle(kind)` replace `BLOCKED_FIX`. Each place keeps the layout it had: Home's
warning in `PhoneHome.tsx` takes `blockedTitle` as its panel's title and `blockedFix` as its text, and Settings' blocked
state in `PhoneNotifications.tsx` shows only the `blockedFix` line, with no title line of its own:

- **app:** "Android blocks notifications from Claude Hive". "Allow them in Android's Settings › Apps › Claude Hive ›
  Notifications. Android won't ask again from here." Both texts are unchanged.
- **shortcut and tab:** "Chrome blocks notifications from the hive". "Allow them in Chrome: ⋮ › Settings › Site
  settings › Notifications › `<origin>`. If that's already allowed, turn on Chrome's notifications in Android's
  Settings › Apps › Chrome › Notifications. Chrome won't ask again from here."

The other two lines in `PhoneNotifications.tsx` that name Android follow the kind the same way:

- **Not asked:** for an app, "Off. Android asks you once, when you turn them on." as now. For a shortcut or a tab,
  "Off. Chrome asks you once, when you turn them on."
- **On:** for an app, "✓ Android lets the hive notify this phone." as now. For a shortcut or a tab, "✓ Chrome lets the
  hive notify this phone."

### The desktop's Remote access panel

The app chip reads "Installed", "Chrome shortcut" or "In Chrome". A shortcut adds the line "Its Settings has steps to
try for a real app." under "Its notifications are set on the phone." It promises no app, since Chrome or Google may
refuse one.

The blocked chip takes its wording from the phone's reported `app`. For `installed` it reads "Android blocks
notifications", as now. For `shortcut`, `browser` or no report yet it reads "Chrome blocks notifications". It keeps the
warning tone either way.

### Docs

- **`CONCEPT.md`** (The Page, Settings on a paired phone): Settings also says whether the hive is an app, a Chrome
  shortcut or a tab, what Chrome's copy-the-URL notification is, and on a shortcut the steps to try for a real app.
  `PRODUCT.md` says nothing about installing, so it doesn't change.
- **`ARCHITECTURE.md`:** the `Phone` table's `app` takes `installed`, `shortcut` or `browser`. The Remote access row
  says the manifest names itself in `related_applications`, so `getInstalledRelatedApps()` tells a real app from a
  shortcut.
- **Changelog:** `docs/changelog/2026-12-03-phone-app-or-chrome-shortcut.md`. It cites
  `2026-12-02-phone-app-and-push-notifications`, whose "Not verified" note this card answers. Its Detail lists the causes
  ruled out and the three left for Try it.

## Open questions

- **Q:** Does Chrome accept `related_applications`' `url` as a path, resolved against the manifest's address?
  **Default:** yes. If it doesn't, the Meshnet listener serves the manifest with the absolute
  `https://<meshnet-ip>:<port>/manifest.webmanifest`, and the static file stays for nothing else.
- **Q:** The real app opens in a Chrome tab with an address bar. This is the 2018 report's symptom on a non-default
  port. **Default:** the card lands as built, and I suggest a separate idea: serve the phone on port 443.
- **Q:** A careful reinstall still gives a shortcut. **Default:** the card lands with the shortcut texts. I then
  suggest a separate idea for you to weigh: a public name for the hive's phone address. That would change how the phone
  reaches the hive, so it isn't this card's to decide.

## Alternatives considered

- **Serve the phone on port 443 in this card.** It stays inside Meshnet, but Chrome's own check accepts any port. The
  2018 report tied a non-default port to an app opening in a tab, not to a shortcut. It would also be a new origin, with
  the address and notifications set up again. It's kept as the follow-up if Try it points at it.
- **Show both settings paths everywhere, with no detection.** It's cheaper, but the brief asks for the right path, and
  after a reinstall nothing would say which one you got.
- **Read `document.referrer` (`android-app://org.chromium.webapk…`).** Chrome sets it only on the launch itself, so a
  reload or the worker's kept shell loses it.
- **A public name or certificate.** Out of scope in the brief. It becomes its own idea if a real app needs it.
- **Run the careful reinstall before sign-off, and cut the spec to the case that holds.** Rejected in the review: one
  build stays right for a second phone or a new Meshnet address, and the shortcut texts are worded to hold after a
  failed retry.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Opus 5.5.** The detection, the `shortcut` value and the texts all hang off one kind, threaded through
  about eight files (`manifest.webmanifest`, `phoneApp.ts`, `PhoneHome.tsx`, `PhoneNotifications.tsx`, a new panel,
  `RemoteAccessPanel.tsx`, `shared/phone.ts`, `phones.ts` and `db/index.ts`). No chunk stands apart, and the texts are
  settled here. The docs and changelog are too small to hand off.

## Amendments

- 2026-12-03: The blocked hint says each place keeps its layout: Home's warning takes the title and the fix, Settings' blocked state only the fix line. "Both use them" could be read as giving Settings a new title line; the build kept the layout each place had.
