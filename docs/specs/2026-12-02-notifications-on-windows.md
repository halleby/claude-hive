# Notifications on Windows

On Windows, the hive sends every notification it sends on macOS as a Windows toast. A toast reads as the hive's own:
"Claude Hive" and its icon in the header, the title, subtitle and message at full width, and an Open button. A click
opens the card or the chat in your browser. The hive talks to Windows' own toast API through the Windows PowerShell
that ships with Windows, running one fixed script the repo carries. It registers itself under your user account, so
nothing is installed, bundled or run as admin. A toast leaves Notification Center once its wait ends. Settings' sound
picker, ▶, the test button and "Can notifications reach you?" all work on Windows, in Windows' own terms. macOS stays
exactly as it is.

The look is the approved mockup, `docs/mockups/notifications-on-windows-e0ca84/`: `index.html` is Settings on Windows,
and `desktop.html` shows the toasts and Notification Center.

## Outcome

**What you get:**

- On Windows, a card joining Home, a project chat's question and the usage limit each arrive as a toast from Claude
  Hive, under the same switches and texts as on macOS. A click on the toast, or on Open, opens the card or chat.
- A toast leaves Notification Center once its card or chat stops needing you, and each card shows only its newest toast.
- On Windows, Settings offers Windows' own sounds (None, Windows default, Email, Messaging, Calendar reminder), each
  with ▶. It names Windows' own problems, each with its fix, and draws the examples as toasts.
- macOS works as it does today.

**How to verify:**

- On Windows, with the hive's page in the background, make a card need you. Within a few seconds a toast shows "Claude
  Hive" and the hive's icon in its header, then the project, the card and what it wants, then Open. Clicking it opens
  the card in the browser.
- Answer the card on the page, then open Notification Center (Windows key + N): the card's toast is gone.
- In Settings on Windows, pick Email, press ▶ (Windows' Email sound plays), then Send a test notification: a toast
  arrives with that sound. Turn on Do not disturb and press Check again: the panel shows the Do not disturb line, and
  ☰ shows no warning mark for it.
- Turn notifications off for Claude Hive in Windows' Settings and press Check again: the panel says "Windows has
  notifications turned off for Claude Hive." with the path to turn them back on, and the test says it didn't show.

## Key decisions

- **Windows' toast API through Windows PowerShell 5.1** (new). Every Windows call runs one fixed script,
  `packages/backend/assets/windows-toast.ps1`, with `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe
  -NoProfile -NonInteractive -ExecutionPolicy Bypass -File`. It never uses `pwsh` 7, whose .NET has no WinRT. The
  request goes in as one base64 argument, so no card title can reach the script as code.
- **Registered as Claude Hive, under your user account** (new). Before each toast the script writes
  `HKCU\Software\Classes\AppUserModelId\ClaudeHive` with `DisplayName` "Claude Hive" and `IconUri`, the existing
  `assets/hive-icon.png`. That gives the toast's header its name and icon. The hive writes nothing under
  `…\Notifications\Settings`, where Windows keeps your own choices, with one exception. If the second open question's
  default turns out wrong, the script writes `ShowInActionCenter` there once, and only when it's missing.
- **A second sender behind `NotificationSender`** (extends). `WindowsToastSender` sits beside
  `TerminalNotifierSender`, and `server.ts` picks one by platform, as it does for the sounds. The notifier's gate asks
  the status's new `canSend` and names no helper. The For you watch, the switches, the settle delay and one notification
  per wait are unchanged.
- **A toast is withdrawn when its wait ends** (new, Windows only). The notifier remembers which waits it sent. When one
  ends, it calls the sender's optional `withdraw(group)`, which removes the toast from Notification Center. At startup,
  `prune` clears the toasts of waits that ended while the hive was down. Each hive has a toast `Group` of its own,
  taken from its database path, and `remove` and `prune` touch only that group. So a second hive (a card's Try it app,
  the tester, a `HIVE_DB=… npm run dev` check) never clears the running hive's toasts. `TerminalNotifierSender` has
  neither method, so macOS doesn't change.
- **A click opens the page through protocol activation** (new). The toast's `launch` and its Open action both carry the
  card's URL with `activationType="protocol"`, so Windows hands the URL to your browser. No COM activator, and nothing
  keeps running after the send.
- **The toast plays its own sound** (new). The `<audio>` element names a Windows sound event, so Do not disturb mutes it
  along with the toast. ▶ plays the file Windows maps that event to, through the same `SystemSounds` interface and
  `POST /api/settings/sound` as on macOS (reuses).
- **`NotifyStatus` says which platform the hive runs on** (breaking, in this repo only). `macos: boolean` becomes
  `platform`, and a `windows` block carries Windows' own reach. Its readers are the notifier, `notifyProblems`, the
  Settings page and their tests.
- **Do not disturb is read from the shell's quiet-hours state** (new). The status call reads
  `WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED` with `NtQueryWnfStateData`, through `Add-Type`, which compiles with the
  .NET Framework that ships with Windows and needs no Visual Studio. If the read fails, the value is unknown and no line
  shows. Do not disturb shows only where it's read at that moment, in Settings' line and the test's answer, and never
  as ☰'s warning mark. Windows turns it on and off by itself, and a mark read at page load would lag behind it.

## Goals

- Tell you on Windows, as on macOS, the moment a card or chat needs you.
- Make the toast read as the hive's own, not a borrowed helper's.
- Make Settings truthful on Windows: its sounds, its problems and its words.

## Non-goals

- Linux, and notifications on a phone paired over Meshnet.
- Withdrawing handled notifications, or an Open button, on macOS.
- A toast that stays on screen until dismissed.
- node-notifier/SnoreToast, BurntToast, a native addon or the Windows App SDK.
- Browser notifications from the page.
- Changing what notifies, or the placeholders.

## Design

### Sending a toast

`notifications/windows.ts` holds `WindowsToastSender`, the pure functions it builds requests with, and
`WindowsSounds`. The script holds every call that touches Windows. It takes one argument: base64 of a UTF-8 JSON
request, `{ op, … }`. It prints one JSON line on stdout, `{ ok: true, … }`, or `{ ok: false, error }` with exit code 1.

- **Ops:** `show { aumid, name, icon, xml, tag, group }`, `remove { aumid, tag, group }`, `prune { aumid, group,
  keep: tag[] }`, `status { aumid }` and `play { event, fallback }`.
- **Text in and out.** The request is base64, so it's plain ASCII on the command line. Windows PowerShell would read
  stdin in the console's OEM code page and break a title with "ø". The script sets `[Console]::OutputEncoding` to UTF-8
  before it prints, so a German error message arrives intact. The script file itself is ASCII only: Windows PowerShell
  reads a `.ps1` without a BOM in the ANSI code page.
- **Running it.** `execRun` runs the script with no shell and a 10 s timeout, as the macOS send does. `show` writes the
  AUMID key, loads the XML into `Windows.Data.Xml.Dom.XmlDocument`, sets `Tag` and `Group`, and calls
  `ToastNotificationManager.CreateToastNotifier(aumid).Show()`.
- **The XML** is built in Node by the pure `toastXml(note)`, with every value escaped. The second `<text>` is left out
  when the subtitle is empty. There's no `appLogoOverride`, so no large icon sits beside the text:

  ```xml
  <toast launch="{open}" activationType="protocol">
    <visual><binding template="ToastGeneric">
      <text>{title}</text><text>{subtitle}</text><text>{message}</text>
    </binding></visual>
    <actions><action content="Open" activationType="protocol" arguments="{open}"/></actions>
    <audio src="ms-winsoundevent:Notification.Default"/>  <!-- or <audio silent="true"/> for None -->
  </toast>
  ```

- **Replacing.** `Tag` is the note's `group` (`hive-<card id>`, `hive-<chat id>`, `hive-usage-limit`, `hive-test`),
  hashed to 16 hex characters, since Windows caps a tag at 64 characters. A newer toast with the same tag and group
  replaces the older one in Notification Center, as `-group` does on macOS.
- **The hive's own group.** `Group` is `hive-` and the first 8 hex characters of a hash of the hive's database path.
  It's the database's, not the port's: the waits live in the database, and a restart on another port (`npm run dev`,
  then a built hive) must still find its last run's toasts.
- **The icon after a second hive.** A second hive still rewrites the shared `IconUri` before its own toasts, so it can
  point the icon at a worktree's PNG that goes with the worktree. The running hive's next toast points it back.
- **Failures.** An `{ ok: false }`, a non-zero exit, a timeout or a script that couldn't run becomes `lastFailure`,
  as on macOS: `PowerShell stopped with "<error>"`, `PowerShell didn't finish within 10 seconds.` or `PowerShell
  couldn't run: …`. On Windows, `blocked` is always false. A good send clears the failure and sets `lastSentAt`.
- **Off for the app.** A delivery is sent even when Windows has toasts off for Claude Hive. Windows drops it, and
  turning toasts back on in Windows works at once, with no status cached in between.

### Can a toast reach you

`status()` runs the `status` op. A read costs one PowerShell start and compiling the Do not disturb read, about a
second or two. So the Windows sender reads afresh only for Check again and the test. Every other read, a page load
included, reuses the last one, unless there's none yet or it's over a minute old.

- **A page load gets a mode of its own.** `GET /api/settings` asks `status({ fresh: "page" })`.
  `TerminalNotifierSender` looks afresh, as it does today. `WindowsToastSender` treats it as a cached read.
- **Check again** sends `GET /api/settings?check=1`, which asks `status({ fresh: true })` on both platforms. The test
  does the same.

```ts
export type NotifyPlatform = "macos" | "windows" | "other";

export interface NotifyStatus {
  platform: NotifyPlatform;            // was macos: boolean
  canSend: boolean;                    // macOS: terminal-notifier found; Windows: always; other: never
  helper: { path: string; version: string | null } | null;   // macOS only
  helperTooOld: boolean;               // macOS only
  windows: {
    setting: "on" | "off-for-app" | "off-for-every-app" | "unknown";   // ToastNotifier.Setting
    doNotDisturb: boolean | null;      // null: it couldn't be read
  } | null;                            // Windows only
  lastFailure: { at: string; message: string; blocked: boolean } | null;
  lastSentAt: string | null;
}
```

`setting` comes from `CreateToastNotifier(aumid).Setting`: `Enabled` is `on`, `DisabledForApplication` is
`off-for-app`, and `DisabledForUser` is `off-for-every-app`. Group policy, a manifest and a failed read all count as
`unknown`. `doNotDisturb` is true when the quiet-hours profile isn't 0. `TerminalNotifierSender` fills `platform` (`macos` or
`other`), `canSend`, and `windows: null`, and otherwise works as today.

### Withdrawing a handled toast

The `Notifier` keeps `shown: Map<key, group>`. A wait goes in when its send answers `ok`, and so does every wait seeded
at startup, since the last run may have left its toast.

- **When a key in `shown` is no longer current,** `check()` calls `sender.withdraw?.(group)` and forgets the key. It
  asks for that check's withdrawals before its sends.
- **At construction,** `sender.prune?.(groups of the current waits)` removes every toast in this hive's own `Group`
  whose tag isn't among them. That covers waits that ended while the hive was down, and the last run's test. Another
  hive's toasts sit in another group and are left alone.
- **One queue, in order.** `WindowsToastSender` runs its `prune`, `withdraw` and `send` calls one at a time, in the order
  they were asked for, with startup's `prune` first. Checks can overlap today: `schedule()` starts the next one from a
  timer while an earlier one still awaits. The queue keeps a slow withdrawal from an earlier check landing after a
  newer toast with the same tag. `status` and `play` don't join the queue.
- **A failed withdraw or prune is only logged.** It never becomes `lastFailure`: Settings' warning is about
  notifications you'd miss.
- **A clicked toast** is taken out of Notification Center by Windows itself.

### Sounds

`WindowsSounds` implements `SystemSounds`. `list()` answers `["Email", "Messaging", "Calendar reminder"]` in that order,
so the stored `sound`, `applyPatch`'s check and `effectiveSound` work unchanged. A stored macOS name reads as the default.

| Tile | Toast `<audio>` | ▶ plays, when the registry has no mapping |
| --- | --- | --- |
| None | `silent="true"` | no ▶ |
| Windows default | `ms-winsoundevent:Notification.Default` | `%SystemRoot%\Media\Windows Notify System Generic.wav` |
| Email | `Notification.Mail` | `Windows Notify Email.wav` |
| Messaging | `Notification.IM` | `Windows Notify Messaging.wav` |
| Calendar reminder | `Notification.Reminder` | `Windows Notify Calendar.wav` |

- **▶ plays the file Windows maps the event to.** The `play` op reads the event's file from
  `HKCU\AppEvents\Schemes\Apps\.Default\<event>\.Current`, falls back to the table's file, and plays it with
  `System.Media.SoundPlayer.PlaySync()`.
- **An empty mapping** means Sound settings set the event to (None). ▶ then answers "Windows plays no sound for Email:
  Sound settings set it to (None)."
- **A newer ▶ ends the older one,** as `MacSystemSounds` does.
- **The interface changes slightly.** `SystemSounds.macos` becomes `platform`, and a new `playable(sound)` decides what
  ▶ may play: a listed name, plus `default` on Windows. `Notifier.playSound` refuses anything else with 400. Its
  messages, and `applyPatch`'s, say "system sound" where they said "macOS sound".

### The test notification

`Notifier.test()` already reads the status fresh first. On Windows:

- **When `setting` is off,** it sends nothing and answers `{ ok: false, message }` with "The test didn't show: Windows
  has notifications turned off for Claude Hive." (or "…for every app.").
- **Otherwise it sends.** When `doNotDisturb` is true, it answers `{ ok: true, doNotDisturb: true }`, a new optional
  field on `TestNotificationResult`.

### Settings

Settings reads the hive's platform from `settings.status.platform`. The words and their places follow the mockup.

| When | Line in Can notifications reach you? | Fix shown |
| --- | --- | --- |
| `setting` is `off-for-app` | Windows has notifications turned off for Claude Hive. | Settings › System › Notifications › Claude Hive |
| `setting` is `off-for-every-app` | Windows has notifications turned off for every app. | Settings › System › Notifications › Notifications |
| `doNotDisturb` | Do not disturb is on: toasts go straight to Notification Center, with no banner and no sound. | Settings › System › Notifications › Do not disturb |
| `lastFailure` | The last notification didn't go out: … (with when) | none |
| `platform` is `other` | Notifications need macOS or Windows. | none |

- **`notifyProblems`** returns these on Windows and today's lines on macOS. `cantReach`, and with it ☰'s warning mark,
  follows every line but Do not disturb. That line shows only in the panel, as of the last read, and Check again reads
  it afresh. Unlike the mockup, ☰ never carries a mark for it.
- **The note under the panel** on Windows: "If the test doesn't show, look in Notification Center (Windows key + N):
  Windows keeps toasts there without showing them while Do not disturb or a focus session is on."
- **The test line** names "the Windows default sound", or "the Email sound". With `doNotDisturb` it reads "Test
  notification sent, with …. Do not disturb is on, so Windows put it straight in Notification Center, without a sound."
- **`SoundPicker`** takes the platform. On Windows it shows: the line "Played by the toast itself, so Do not disturb
  mutes it with the toast."; a "Windows default" tile ("Windows' own notification sound") with ▶; and the section label
  "Windows sounds". macOS is as today. Elsewhere it shows "Default" with no system named.
- **`TextsPanel`'s examples** on Windows are drawn as the toast. The header holds the hive's icon (`/favicon.svg`, the
  fixed-colour file the toast's PNG is rendered from) and "Claude Hive". Then come the title in semibold, the subtitle
  and the message in secondary ink, and Open across the bottom. They sit on the banner's popover ground and use role
  tokens only. A new `--notify-toast-icon-size` (16px) goes in `tokens.css`.
- **The Theme note** names the system the browser runs on, read from `navigator.userAgentData.platform` or
  `navigator.platform`: "Follows Windows, and switches when Windows does." On an unknown system it says "your system".
  It doesn't use the hive's platform, because Match system follows the browser's machine, and that panel shows before
  the settings load.

### Docs

`CONCEPT.md` says notifications arrive on macOS or Windows, and that on Windows a handled one leaves Notification
Center. `ARCHITECTURE.md`'s Notifier row, Project Structure (`assets/windows-toast.ps1`), Tech Stack row, API lines
(`/api/settings/sound`) and the `notifications` setting's sound describe both platforms. A changelog entry,
`2026-12-02-windows-toasts`, cites `2026-11-30-runs-on-windows`, whose "Still macOS only" line this change ends.

## Open questions

- **Q:** Does Windows 11's Do not disturb toggle show in the WNF quiet-hours state? **Default:** yes, and Try it checks
  it against the real toggle. If it doesn't, `doNotDisturb` stays null, no line shows, and nothing else changes.
- **Q:** Do toasts stay in Notification Center for an app registered only under `Classes\AppUserModelId`? **Default:**
  yes. If they don't, the script sets `ShowInActionCenter` to 1 under `Notifications\Settings\ClaudeHive`, and only when
  that value is missing.
- **Q:** When a card's wait ends and its next one starts at the same moment (Spec ready, then Waiting), the old toast is
  withdrawn and the new one pops up after the 3 s settle. Is that fine? **Default:** yes. Keeping the old toast until
  the new one replaces it would leave a stale toast whenever the new wait is silenced.
- **Q:** Should group policy turning notifications off get a line of its own? **Default:** no. It reads as `unknown`
  and shows nothing, since it doesn't happen on a personal desktop.

## Alternatives considered

- **node-notifier's SnoreToast, or BurntToast.** SnoreToast shows a bundled program's name and look. BurntToast needs a
  module you install. The brief rules both out.
- **A native addon or the Windows App SDK.** Both need Visual Studio's C++ tools to build.
- **One PowerShell process kept running, fed over stdin.** It would save about a second per toast, but needs a
  lifecycle: restarts, stopping it on exit, and stdin's code page. Notifications are rare, so the hive starts a
  process for each call.
- **`-EncodedCommand` with the script inlined.** It needs no file, but antivirus software flags the pattern.
- **`SHQueryUserNotificationState` for Do not disturb.** It's documented, but it's reported not to follow Focus assist
  or Do not disturb on Windows 10 and 11.
- **Playing ▶ in the page.** Chrome plays `.wav`, but the page may be on a phone. The sound belongs on the machine that
  shows the toast, and reusing the endpoint keeps one path for both platforms.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 2 chunks.** The lead first settles the shared types (`NotifyStatus`,
  `TestNotificationResult`, `SystemSounds`). Then it builds the backend: `assets/windows-toast.ps1`,
  `notifications/windows.ts`, the notifier's withdraw, prune and `test()`, and `server.ts`. It tries all of it by hand
  on this Windows machine: toast, click, removal, Do not disturb.
- **Once the types are settled, two subagents run in parallel.** One builds the frontend against the mockup:
  `pages/Settings.tsx`, `components/settings/SoundPicker.tsx` and `TextsPanel.tsx`, `components/notifyProblems.ts`,
  `components/theme.tsx`, `styles/tokens.css` and their tests. The other updates `CONCEPT.md` and `ARCHITECTURE.md`
  from this spec. The lead writes the changelog last, since only it knows what its hand checks covered.
- **Opus 5.5 lead, Sonnet 5.5 for the frontend, Haiku 5.5 for the docs.** The WinRT and registry work carries the
  design risk and can only be checked on Windows. The frontend follows a settled type and an approved mockup.
