# Hive mark in the phone's status bar

A hive notification on the paired Android phone sometimes puts a bell in the status bar, not the hive's three cells.
The bell is the installed app's own fallback icon. Chrome uses it only when the notification's badge didn't load.
The service worker names the badge by URL, `/hive-badge-96.png`, so Chrome fetches it from the hive over Meshnet each
time a push arrives. When the phone can't reach the hive at that moment, the fetch fails and the bell shows. The fix
puts the badge and the coloured icon inside `sw.js` as `data:` URLs, so a notification never needs the network.

## Outcome

**What you get:**

- Every hive notification on the phone puts the three-cell mark in the status bar, also when the phone can't reach
  the hive over Meshnet as the push arrives.
- The notification shows at once, with the hive's coloured icon in the shade, and doesn't wait for the hive to
  answer.
- A changelog entry that records why the phone drew a bell, and what was ruled out.

**How to verify:**

- Open `/sw.js` on the card's app. Every notification it shows takes `badge` and `icon` from two
  `data:image/png;base64,` URLs. The file names `/hive-badge-96.png` and `/hive-icon-192.png` nowhere.
- Open each `data:` URL in a browser tab, beside its file. The badge shows the same three white cells on transparent
  as `/hive-badge-96.png`. The icon shows the same tile as `/hive-icon-192.png`.
- After Land on main and Restart and update, open the hive app on the phone once. Turn Meshnet off on the phone.
  Let a card wait on the desktop. Within a few seconds, the status bar shows the three cells, not a bell. The
  notification has the card's own text and the hive's coloured icon.
- Turn Meshnet on, and let another card wait. The status bar shows the three cells again.

## The result

- **What:** The phone app's service worker, `packages/frontend/public/sw.js`, with the badge and the icon inline, and
  a changelog entry with the cause.
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **The badge and the icon go inline as `data:` URLs** (new). `sw.js`'s `BADGE` becomes `data:image/png;base64,`
  followed by the bytes of `hive-badge-96.png`, and `ICON` the same for `hive-icon-192.png`. They are the worker's
  first inline resources. Chrome then fetches nothing before it shows a notification.
- **The PNGs stay the source** (reuses). `hive-badge-96.png` and `hive-icon-192.png` keep their place, their route
  over Meshnet and their row in `DESIGN-PRINCIPLES.md`. `hive-icon-192.png` also stays the manifest's icon.
  `pwa.test.ts` checks each inline copy against its file's bytes, so a redrawn PNG fails the test until its constant
  follows it.
- **Hand-written constants, no build step** (reuses). `sw.js` stays plain JavaScript that Vite copies as it is, as
  its header says. About 10 KB of base64 doesn't earn a generator.
- **No manifest change** (reuses). Current Chrome sends Google's WebAPK server no badge icon, so a `monochrome`
  manifest icon can't replace the app's bell. The manifest stays as it is, and the phone needs no reinstall.
- **Two existing tests change their expected badge and icon** (extends). The wait test and the status test in
  `pwa.test.ts` expect the two `data:` URLs in place of `/hive-badge-96.png` and `/hive-icon-192.png`. The tests get
  stricter, not weaker. Your sign-off approves this edit.

## Goals

- The hive's mark in the status bar for every hive notification, whatever the phone's connection to the hive.
- The cause on record, so nobody chases the app icon or the manifest again.

## Non-goals

- The shade's header and the launcher icon.
- Chrome's own "Tap to copy the URL for this app" notification.
- The desktop's notifications on macOS and Windows, and phones other than Android.
- Push delivery itself: urgency, TTL and when Google's push service wakes the phone.

## Design

### The cause, found on the phone over adb (2026-12-15)

The phone is a Galaxy SM-S948B on Android 17 (SDK 37), One UI 9.0. The hive app is a real WebAPK,
`org.chromium.webapk.a71e81cf083618e30_v2`, installed on 2026-12-04, target SDK 33.

- **The bell is in the app.** The pulled APK has `drawable/notification_badge` (`0x7f050002`), five PNGs from 24×24 to
  96×96. The 96×96 one is a bell on transparent. Google's WebAPK server builds this file. Chromium's 2016 change "Make WebAPKs
  use bell icon in status tray for notifications" made it the WebAPK default.
- **Chrome uses it only as a fallback.** `WebApkServiceClient.fallbackToWebApkIconIfNecessary` decodes the app's small
  icon (`getSmallIconId()`). It sets it as the status bar icon only when the notification has no badge bitmap
  (`!builder.hasStatusBarIconBitmap()`).
- **The worker always names a badge.** Every `showNotification` call in `sw.js` passes `badge: BADGE`. So a bell means
  Chrome had no badge bitmap: the fetch of `/hive-badge-96.png` failed.
- **The fetch goes over Meshnet, and the push doesn't.** A push reaches the phone through Google's push service. A
  wait's push is `urgency: "high"` (`notifications/phones.ts`), so it wakes a dozing phone. Chrome then fetches the
  badge and the icon from `https://<meshnet-ip>:4317`. While Meshnet reconnects, or while the hive restarts, that
  fetch fails.
- **The badge works when the hive answers.** The status notification on the phone on 2026-12-15 carried
  `Icon(typ=BITMAP size=96x96)`, and SystemUI's `StatusBarIconView` drew that bitmap, tinted white. A status push is
  `urgency: "normal"` and usually arrives while the phone is awake.
- **A second way to the bell: Chrome's own notification.** Chrome shows a notification only after every image fetch
  ends (`notification_resources_loader.cc`). Each fetch has a 90 s limit (`kImageFetchTimeout`). The push event also
  has a 90 s limit, and Chrome stops the worker there (`kPushEventTimeoutSeconds`). While a fetch hangs, a wait's
  notification is up to 90 s late. When the push's limit ends first, the worker shows nothing. Chrome then shows its
  own notification, which has no badge, so the bell shows. A fetch that fails fast, such as a refused connection
  while the hive restarts, has no such delay. Not checked: whether a fetch with Meshnet off hangs or fails fast, and
  which limit ends first. Both images inline close this way too.
- **Ruled out:** the badge's shape (the brief's check at 18–48 px); One UI swapping in the app's own icon (SystemUI
  holds the 96×96 bitmap, not the app icon); a missing monochrome app icon. Current `webapk_proto_builder.cc` adds
  only `PRIMARY_ICON`, `SPLASH_ICON` and `SHORTCUT_ICON` images, so no manifest icon reaches `notification_badge`.
- **Not seen yet:** the notification record of a bell itself. Android kept no history of an earlier hive notification.

To tell the two icons apart in `adb shell dumpsys notification --noredact`: the hive's badge is a 96×96 bitmap. The
app's bell is the app's resource, or a bitmap decoded from its 72×72 xxhdpi file, at about 68×68 on this phone's
450 dpi.

### The change

`sw.js` keeps two constants, with a comment that names their sources:

```js
// hive-icon-192.png and hive-badge-96.png, inline, so a push needs no network: when Chrome can't fetch the badge,
// it shows the installed app's own bell, and while a fetch hangs, the notification waits
// (docs/specs/2026-12-15-hive-mark-in-the-phone-s-status-bar.md).
const ICON = "data:image/png;base64,iVBORw0KGgo…";
const BADGE = "data:image/png;base64,iVBORw0KGgo…";
```

The three `showNotification` calls already use `ICON` and `BADGE`, so nothing else in the worker changes.
`pwa.test.ts` builds each expected value from its file, for example
`"data:image/png;base64," + readFileSync(hive-badge-96.png).toString("base64")`. It expects both values in the wait,
status and unreadable-push notifications. It also reads `ICON` and `BADGE` out of the worker's source and checks that
they decode to a 192×192 and a 96×96 PNG.

The phone picks up the new worker once the main hive runs it: Chrome checks `/sw.js` on the app's next start, and the
worker's `skipWaiting` and `clients.claim` put it in charge at once.

The changelog entry, `docs/changelog/2026-12-15-inline-notification-images.md`, carries the cause above in its
Detail: the WebAPK bell, Chrome's fallback, the Meshnet fetch, Chrome's own notification after 90 s, the rejected
monochrome icon, and that the bell's own record wasn't seen.

## Open questions

- **Q:** Should the developer first catch a bell's notification record on the phone, to see the fallback in the act?
  It needs you to turn Meshnet off before the change. **Default:** no. The change removes both fetches, whatever
  stops them. The after-landing check with Meshnet off shows the cause and the fix together.

## Alternatives considered

- **A `monochrome` icon in the manifest, then a reinstall.** The brief's lead. Current Chrome doesn't pass a badge icon
  to the WebAPK server, so the app's bell would stay. Rejected.
- **Keep the badge in the worker's cache.** A service worker doesn't see its own notification fetches, and it can't
  make a `blob:` URL. Rejected.
- **Wait for the hive before the notification shows.** Chrome needs a notification for each push, within the push
  event's time. The phone may not reach the hive for minutes. Rejected.
- **Keep the icon a URL, and say a notification can be up to 90 s late.** The review's option. It leaves the late
  notification and Chrome's own bell in place. You picked inline. Rejected.
- **Measure first with Meshnet off, then pick.** The review's option. Inline removes the fetch whatever the
  measurement shows, so it would decide nothing. Rejected.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Single agent, Sonnet 5.5.** Two constants in `sw.js`, their tests in `pwa.test.ts` and one changelog entry. The
  cause is already found, so nothing is left to interpret.
