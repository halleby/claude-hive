# A paired phone installs the hive as an app and gets notifications over Web Push

On an Android phone paired over Meshnet, Chrome offers to install Claude Hive, and the installed app opens on Home. Turning
notifications on (a press, with Android's one permission prompt) sends each new wait the phone's own switches allow
through Google's push service, with the app closed, plus a silent status line in the shade.
Spec: `docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md`.

## Detail
- Rejected the `web-push` package. It brings transitive packages for what `node:crypto` already does. The VAPID token
  and RFC 8291's `aes128gcm` encryption are in `notifications/webPush.ts`, checked in its test against RFC 8291's worked
  example, the way `remote/tls.ts` encodes certificates by hand.
- Rejected a separate `offline.html`. It would need its own copy of the look outside `tokens.css`. The worker keeps the
  app's own shell instead: its kept `index.html` answers navigations when the hive can't be reached within 4 s.
- The manifest link and `/sw.js` registration live in `components/phoneApp.ts`, run by the gate once a phone is paired
  over https, not in `index.html`. Put in `index.html`, desktop Chrome on localhost would offer to install the hive.
- The push-service allowlist (`isAllowedEndpoint`) is https on port 443 at `fcm.googleapis.com`,
  `updates.push.services.mozilla.com`, `web.push.apple.com` or a host ending `.notify.windows.com`, with no user, no
  password and no IP literal. A phone hands the hive its endpoint URL, so the hive must never send a request to an
  arbitrary address that could reach your own network. Redirects are refused.
- Every push is padded to the 3 KB plaintext limit with RFC 8188's zero padding, so a push service can't read the
  status line ("Idle", "2 working · 1 needs you") off a push's size; the push-path review found the sizes differed.
- A request body that isn't the gzip, deflate or br it claims to be is a 400, not a logged 500, so an unpaired
  Meshnet peer can't write to the hive's log with it (`bodyError` in `app.ts`); the push-path review found it.
- A phone's wait held back by Stay quiet is kept in memory per phone and sent later. The desktop drops such a wait for
  good; the phone doesn't, because a page left in front by someone who walked away would otherwise silence it.
- Not verified: installing on a real Android phone (the spec's How-to-verify bullets); whether Chrome makes a real
  installed app (a WebAPK) or only a shortcut under the hive's own CA, where the blocked line's path would name Chrome,
  not Claude Hive; delivery through FCM with the app closed and the phone dozing.
- "Can't reach the hive" takes about 8 s with Meshnet off: the worker's 4 s wait for the network, then the gate's
  first read's 4 s, with the screen blank until then. The spec's How-to-verify first said about 4 s; its 2026-12-02
  amendment keeps it as built, about 8 s. A real phone hasn't timed it.
