# Phone on adb in the desktop header

The desktop header shows a quiet adb item after the usage meter: "Phone · USB", "Phone · Wireless", "Emulator",
"2 phones", "No phone" or "adb not answering". A phone step or a run-once install no longer fails with "no device" as a
surprise. The backend's `AdbWatcher` keeps one connection to adb's own server, which pushes every change of its device
list; the page refetches the desktop-only `GET /api/adb` on `adb.updated`.

## Detail

- Rejected polling `adb devices -l` every 2 s: about 43,000 processes a day, and an adb client of another version kills
  the running server, so the hive's adb and Android Studio's would restart each other's server.
- Rejected `adb track-devices -l` as a child process: on Windows no output reached a pipe within 4 s, and it has the
  same version fight when it starts.
- `adb start-server` runs with `cwd` set to adb's own folder. On Windows a server started from a card's worktree would
  hold that folder, and Park and the landing couldn't remove it. It waits for `exit`, never `close`: the server inherits
  the client's handles, so a piped `close` never comes. After 10 s only the client is killed.
- The hive starts adb's server at most once every 30 s, and leaves it running at exit. A deliberate `adb kill-server`
  is undone within about 2 s while the hive runs.
- A server that takes the connection but sends no list within 10 s counts as not answering (`answerMs`).
- Linux's `no permissions (…)` state has spaces in it, and the line parser reads only its first word, "no". It isn't
  parsed further.
- `adb.updated` carries no body, as `remote.updated` does: carrying the status would put device serials and models on
  every paired phone's stream. It is a quiet event for the Notifier.
- The transport comes from the serial, never adb's `usb:` field, which adb on Windows leaves out of the `-l` lines.
- `docs/architecture/project-structure.md` said 53 line icons while `svg/` held 56. It now says 57, the real count with
  `smartphone.svg`.
- CONCEPT.md's "Phone" bullet is short and points to the spec: CLAUDE.md and its loaded docs had about 300 bytes left
  under the 140k limit. They now hold 139,961 bytes with LF line ends. `wc -c` on a Windows checkout counts CRLF and
  reads about 900 more. ARCHITECTURE.md has no section left to move out.
- Known gap: from 688 to 711 px wide, with a usage meter that shows the session, week and Fable windows, the header
  takes a second row that it doesn't take without the item. There the item is its icon alone, so the icon's 24 px
  (with its gap) is what tips it. With "No plan limits" the header kept one row from 641 to 2560 px. Measured on `/`
  and `/settings` in Andon light, 1 px steps.
- A refused connect to 127.0.0.1 failed in 2 ms on this Windows 11 PC, so the watcher's tests use real refused ports
  and a fake adb server on a free port. They never open 5037 or run a real adb.
