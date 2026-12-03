# The phone tells a real app from a Chrome shortcut, and every hint follows it

A paired phone now knows whether the hive is a real app, a Chrome shortcut or a Chrome tab, from Chrome's
`getInstalledRelatedApps()`; `display-mode: standalone` matches a shortcut too. Its Settings says which, explains
Chrome's "Tap to copy the URL for this app" notification, and offers steps to try for a real app on a shortcut. The
blocked hints and the desktop's phone list name Android or Chrome to match. This answers the "Not verified" note in
`2026-12-02-phone-app-and-push-notifications`. Spec: `docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md`.

## Detail
- Ruled out as the reason the phone got a shortcut: the certificate (Chrome offered the install, which it does only for
  a page it treats as securely served), the manifest (Chrome's WebAPK check refuses only URLs with a user name or
  password, and the icons, `standalone` and the worker's fetch handler are all there), and the IP address and port.
- Left for Try it, since nothing on the desktop can tell them apart: Create shortcut was pressed in place of Install;
  the phone has no Play Store Chrome can install a WebAPK through; or Google's WebAPK server or Play refused or failed,
  and Chrome made a shortcut without saying so. A careful reinstall settles it. A 2018 Chromium thread says WebAPKs
  can't be made for URLs the internet can't reach, while a home-network site in the same thread got one.
- `related_applications`' `url` is a path, `/manifest.webmanifest`, resolved against the manifest's address. Whether
  Chrome accepts a path there is untested; the fallback, the Meshnet listener serving the manifest with the absolute
  `https://<meshnet-ip>:<port>/manifest.webmanifest`, isn't built. No `prefer_related_applications`, so installing
  works as before.
- The related-apps read is capped at 3 s (`APP_KIND_CAP_MS`); a missing API, a rejection, a throw or the cap counts a
  standalone page as a shortcut and any other page as a tab. Only a listed real app is told apart.
- The kind is read on each start and again whenever the page comes back to the front, and reported only when it
  differs from the last report, so a reinstall shows and reaches the desktop without a reload. `appinstalled` reports
  `browser`: Chrome fires it before Google has built the app.
- The phone's notification panel shows its loading line, and Home's blocked warning shows nothing, until the kind is
  known, so neither names the wrong settings path first. Home's offer shows only standalone, so its warning is a real
  app's or a shortcut's; a tab's wording shows in Settings.
- `AppKind` (`app`, `shortcut`, `tab`) stays in the frontend, in `components/phoneApp.ts`; the wire type is
  `PhoneApp` (`installed`, `shortcut`, `browser`). A row stored as `installed` before this change stays until the
  phone reports again.
- Not verified on a real phone: every How-to-verify bullet (the panel's kinds, the reinstall, the notification's top
  line, hiding Chrome's notification, the blocked path), and the new panel's look, which renders only on a paired
  phone's https page.
