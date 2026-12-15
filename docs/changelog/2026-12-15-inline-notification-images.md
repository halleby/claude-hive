# Notification images inline in the phone's service worker

The phone app's `sw.js` now holds `hive-badge-96.png` and `hive-icon-192.png` as `data:` URLs in `BADGE` and `ICON`.
Chrome fetches nothing before it shows a hive notification. So the status bar shows the hive's three cells, not a bell,
also when the phone can't reach the hive over Meshnet as a push arrives. The PNGs stay the source: `pwa.test.ts` checks
each inline copy against its file's bytes. Cause and fix: `docs/specs/2026-12-15-hive-mark-in-the-phone-s-status-bar.md`.

## Detail

- **The bell is the WebAPK's own fallback.** The installed app (`org.chromium.webapk.a71e81cf083618e30_v2`, on a
  Galaxy SM-S948B, Android 17, One UI 9.0) carries `drawable/notification_badge`, a bell that Google's WebAPK server
  builds. Chrome's `WebApkServiceClient.fallbackToWebApkIconIfNecessary` uses it only when the notification has no
  badge bitmap. The worker always named a badge, so a bell meant the fetch of `/hive-badge-96.png` failed.
- **The push and the fetch take two ways.** A push reaches the phone through Google's push service. A wait's push is
  `urgency: "high"`, so it wakes a dozing phone. Chrome then fetched the badge and icon from the hive over Meshnet,
  which fails while Meshnet reconnects or the hive restarts. A status push, `urgency: "normal"`, usually arrived while
  the phone was awake: its record on 2026-12-15 held the 96×96 badge bitmap.
- **A second way to the bell: Chrome's own notification.** Chrome shows a notification only after every image fetch
  ends, with a 90 s limit per fetch (`kImageFetchTimeout`). The push event also has a 90 s limit
  (`kPushEventTimeoutSeconds`). While a fetch hung, a wait's notification was up to 90 s late. When the push's limit
  ended first, the worker showed nothing, and Chrome showed its own notification with no badge. Inline images close
  this too. Not checked: whether a fetch with Meshnet off hangs or fails fast.
- **Rejected a `monochrome` manifest icon and a reinstall.** Current `webapk_proto_builder.cc` sends the WebAPK server
  only `PRIMARY_ICON`, `SPLASH_ICON` and `SHORTCUT_ICON` images, so no manifest icon reaches `notification_badge`. The
  manifest is unchanged, and the phone needs no reinstall.
- **Rejected keeping the badge in the worker's cache.** A service worker doesn't see the fetches of its own
  notification images, and it can't make a `blob:` URL.
- **Rejected waiting for the hive before the notification shows.** Chrome needs a notification within the push event's
  time, and the phone may not reach the hive for minutes.
- **Ruled out:** the badge's shape (checked at 18–48 px), and One UI swapping in the app icon (SystemUI held the 96×96
  bitmap).
- **Not seen:** a bell's own notification record. Android kept no history of an earlier hive notification. To tell
  them apart in `adb shell dumpsys notification --noredact`: the hive's badge is a 96×96 bitmap, and the app's bell
  is the app's resource or a bitmap of about 68×68 on a 450 dpi phone.
- **Hand-written constants, no build step.** `sw.js` stays plain JavaScript that Vite copies as it is. A redrawn PNG
  fails `pwa.test.ts` until its constant in `sw.js` follows it.
- **The phone picks up the new worker** on the app's next start once the main hive runs it: `skipWaiting` and
  `clients.claim` put it in charge at once. Verification on the phone with Meshnet off waits for the landing.
