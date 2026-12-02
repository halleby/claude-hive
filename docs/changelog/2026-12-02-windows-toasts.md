# Notifications reach you on Windows, as toasts from Claude Hive

On Windows every notification the hive sends on macOS now arrives as a toast headed "Claude Hive" with the hive's
icon, with an Open button, and leaves Notification Center once its card or chat stops needing you. Settings' sounds,
▶, the test and "Can notifications reach you?" speak Windows' own terms. This ends the "Still macOS only" line of
`2026-11-30-runs-on-windows`. Spec: `docs/specs/2026-12-02-notifications-on-windows.md`.

## Detail
- **Windows PowerShell 5.1, never `pwsh` 7:** its .NET has no WinRT. Every call runs
  `packages/backend/assets/windows-toast.ps1` with `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File` and one
  base64 argument (UTF-8 JSON), so a card title never reaches the script as code and a title with "ø" survives
  Windows PowerShell's OEM code page. The answer is written to stdout as UTF-8 bytes, not through the console's
  encoding. `execRun` now runs with `windowsHide`, so the child gets a console of its own: no window flashes, and its
  code-page change can't reach the terminal the hive runs in.
- **The script must stay ASCII:** Windows PowerShell reads a `.ps1` without a BOM in the ANSI code page. A test checks
  it, so an em dash or a smart quote in a comment fails the suite.
- **The icon is shared by every hive on the machine:** `HKCU\Software\Classes\AppUserModelId\ClaudeHive` holds one
  `IconUri`, rewritten before each toast. A second hive (a card's Try it app, a worktree's hand check) points it at its
  own worktree's PNG; the running hive's next toast points it back.
- **The toast group comes from the database path** (`hive-` and 8 hex of its SHA-256), not the port: a restart on
  another port must still find its last run's toasts, and a second hive with its own database never withdraws or
  prunes the running hive's.
- **A wait that ends while its toast is being sent** is withdrawn as soon as the send answers: the check that saw it
  end didn't know it was shown.
- **Do not disturb is read from WNF quiet hours** and never raises ☰'s mark: Windows switches it by itself, and a mark
  read at page load would lag behind.
- **Group policy turning notifications off** reads as `unknown` and shows no line, as the spec decided.
- **Open question 2, settled:** toasts from an app registered only under `Classes\AppUserModelId` stay in Notification
  Center (they're in `ToastNotificationHistory`, and the banner shows too), so the script writes nothing under
  `Notifications\Settings`.
- **Open question 1, still open:** the WNF quiet-hours read answered `false` with Do not disturb off; whether it
  follows Windows 11's Do not disturb toggle wasn't checked, since the toggle can't be flipped from a script. Try it
  checks it; if it doesn't follow, `doNotDisturb` stays null and no line shows.
- **The test takes about 4 s on Windows:** it reads the status afresh first (a PowerShell start and compiling the Do not
  disturb read), then starts another PowerShell to show the toast.
- **Checked by hand on Windows 11, with a second hive on its own database and port:** a card that joined Home sent a
  toast headed "Claude Hive" with the icon, then the project, the card, what it wants and Open; the toast left
  Notification Center about 3 s after its wait ended (the throwaway card was deleted, since Park isn't built); ▶ Email and Windows default answered ok and None
  was refused; the test toast arrived with the Email sound named; a restart cleared its last run's test toast and left
  another group's toasts alone; with Windows reporting Claude Hive off, Settings showed the off-for-app line with its
  path, ☰ its mark, and the test said it didn't show.
- **Not checked by hand:** a click on the toast or on Open opening the card (protocol activation, in the XML); hearing
  the sounds; Do not disturb's line and its missing ☰ mark (unit tests only); "off for every app".
- **Windows' per-app switch isn't the registry:** writing `Enabled` under `Notifications\Settings\ClaudeHive` reached
  `ToastNotifier.Setting` only after a delay, and removing it or writing 1 didn't switch it back. A hand check of the
  off-for-app line should use Windows' Settings, as the spec says, never the registry.
