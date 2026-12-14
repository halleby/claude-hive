# Phone connection status in the header

The desktop header gets a quiet adb item next to the usage meter. It says whether a phone or emulator is on adb, and
how: "Phone · USB", "Phone · Wireless", "Emulator", "2 phones" or "No phone". A backend watcher keeps one connection
open to adb's own server and asks it to push each change of its device list. The page reads the list from a new
desktop-only route and refetches it on a new `adb.updated` event. Then a phone step or a run-once install no longer
fails with "no device" as a surprise.

In this spec, "the adb item" is the new header item and "device" is anything adb lists. "The paired phone" is the phone
over Meshnet (Remote access). The adb item does not show its status.

## Outcome

**What you get:**

- The desktop header always shows the adb item after the usage meter: "Phone · USB", "Phone · Wireless", "Emulator"
  or "No phone". With two or more devices it says "2 phones", and its tooltip lists each one. When adb's server
  doesn't answer, it says "adb not answering".
- A device that is not ready shows adb's word for its state, for example "Phone · USB · unauthorized".
- On a window narrower than 94rem, the item is its phone icon alone, with the same tooltip.
- The item changes within a few seconds of a plug-in, an unplug or a wireless connect.
- The item is quiet ink with a phone icon. It has no status colour, no button and no link.

**How to verify:**

- Open the hive on the desktop with no device on adb. The header shows "No phone" after the usage meter, in the same
  secondary ink as the header's tabs.
- Plug in a phone that allows USB debugging. Within a few seconds the item says "Phone · USB", and its tooltip names
  the phone's model. Unplug it. Within a few seconds the item says "No phone".
- Connect the phone over Wireless debugging, and start an emulator. The item says "2 phones". Its tooltip has one line
  for each, with "Wireless" and "Emulator".
- Plug in a phone that has not allowed this PC yet. The item says "Phone · USB · unauthorized". Tap Allow on the phone.
  The item says "Phone · USB".
- On a test hive whose `fixed-adb.json` sets an `error`, the item says "adb not answering", and its tooltip gives the
  reason.
- Narrow the window to 90rem. The item is the phone icon alone, and its tooltip still lists the devices. With the
  longest label, "Phone · USB · unauthorized", the header keeps one row at every width where it keeps one row today,
  except from 688 to 711 px. There, with the usage meter showing the session, week and Fable windows, it takes a
  second row.
- On a hive with no adb (or a test hive whose `fixed-adb.json` says `"found": false`), the header has no adb item.
  Narrow the window below 40rem, or open the hive on the paired phone: no adb item either.

## The result

- **What:** The app: an adb phone status item in the desktop header
- **Goes to:** The app
- **Steps outside the repo:** none.

## Key decisions

- **Talk to adb's server over its socket** (new). The watcher keeps one TCP connection to `127.0.0.1:5037` and sends
  `host:track-devices-l`. The server pushes the whole device list on every change, so the hive polls nothing. It
  starts no `adb devices` either: an adb client of another version kills a running server, and the hive's adb would
  then fight Android Studio's. Checked on 2026-12-14 against adb 1.0.41 (platform-tools 37.0.3): the server answered
  `OKAY`, then `0000` for an empty list, and kept the connection open.
- **The hive starts adb's server when none answers** (new). When the port refuses, the watcher runs
  `adb start-server`, at most once every 30 s. It leaves the server running at exit. Without a server no USB phone
  shows, so "No phone" would be wrong.
- **Where adb is** (new). The watcher looks for `adb` on `PATH`, then in `$ANDROID_HOME/platform-tools`,
  `$ANDROID_SDK_ROOT/platform-tools` and the SDK's default folder (`%LOCALAPPDATA%\Android\Sdk\platform-tools` on
  Windows, `~/Library/Android/sdk/platform-tools` on macOS). No adb found and no server on the port means
  `found: false`, and the page shows no item.
- **Transport from the serial** (new). `emulator-…` is Emulator. `host:port`, or an mDNS name with
  `._adb-tls-connect._tcp` or `._adb._tcp`, is Wireless. Anything else is USB. adb's `usb:` field can't decide this,
  because adb on Windows leaves it out of the `-l` lines.
- **Desktop only, as Restart and update is** (reuses). The guard and the route answer 403 to a phone on `/api/adb`.
  `adb.updated` carries no body, and the desktop page refetches `GET /api/adb`. So no serial or model reaches a
  paired phone's stream, and the paired phone's header has no item.
- **The words live in shared** (reuses). `adbLabel()` and `adbLines()` in `packages/shared/src/adb.ts` make the label
  and the tooltip lines, as `resetWords` does for the usage meter. The page draws them and makes no words of its own.
- **A quiet item with one new icon** (extends). The adb item is plain text in `--color-text-secondary`, after the
  `smartphone` line icon, mapped as `navigation.adb`. It is not a button or a link, so it takes no focus. Its tooltip
  is a `title`, and a visually hidden copy of the same lines reads it to a screen reader. Below 94rem it is the icon
  alone, and its label stays its name, visually hidden: a fifteenth icon-alone place in `docs/DESIGN-PRINCIPLES.md`.
- **A label for a silent server** (new). While adb's server doesn't answer, the item says "adb not answering", never
  "No phone". Before the watcher's first try settles, the item draws nothing.
- **A `fixed-adb.json` test seam** (reuses). As `fixed-usage.json` does for usage, a `fixed-adb.json` beside the
  database stands in for adb's server. Then a card's test hive can show any device list without a phone.

## Goals

- See at a glance whether adb has a phone, and over what, before a phone step or a run-once install.
- See when a phone still waits for you to tap Allow (`unauthorized`) or has dropped (`offline`).

## Non-goals

- Connecting, pairing or reconnecting a device from the hive (`adb connect`, `adb pair`, `adb reconnect`).
- A click action on the item.
- Running anything on a device. Installs and phone steps stay where they run now.
- iPhones and other devices that adb does not list.
- The paired phone's own connection over Meshnet. Its status stays as it is.

## Design

### The watcher (`packages/backend/src/adb/`)

`AdbWatcher` holds an `AdbStatus` and emits `adb.updated` on the hub when the status changes:

```ts
export type AdbTransport = "usb" | "wireless" | "emulator";
export interface AdbDevice { serial: string; state: string; transport: AdbTransport; model: string | null }
export interface AdbStatus { found: boolean; settled: boolean; devices: AdbDevice[]; error: string | null }
```

- **The status at start.** The watcher starts with `settled: false`, no devices and no error. `settled` turns true
  at the first answer from adb's server, or when the first try fails after `adb start-server`. It stays true.

- **Start.** `server.ts` makes the watcher with the hub, the database's folder and the platform, and calls `start()`
  after `usage.start()`. The exit handler calls `stop()`, which closes the socket and clears the timers. It does not
  stop adb's server.
- **The connection.** The port is `ANDROID_ADB_SERVER_PORT` when set, else 5037. The watcher sends the request as adb
  frames it: four hex digits of length, then `host:track-devices-l`. The server answers `OKAY`, then one message per
  change: four hex digits of length and the device list, one line per device. `FAIL` and a message is an error.
- **A closed or refused connection.** The watcher empties the device list, sets `error` to the reason, and connects
  again after 2 s. The label says "adb not answering" until the server answers again, and the answer clears `error`. A refusal runs `adb start-server` first, when adb was found and the last start was 30 s ago or
  more. The start runs with `stdio: "ignore"` and `windowsHide: true`, waits for `exit` (never `close`), and gives up
  after 10 s. On Windows the server it starts inherits the client's handles, so a piped `close` never comes.
- **Parsing a line.** The watcher splits on whitespace: the serial, the state, then `key:value` fields. `model:Pixel_7`
  becomes the model "Pixel 7". An `unauthorized` device has no model, so its model is null. The serial gives the
  transport (see Key decisions).
- **Changes only.** adb sends several lists in a row while a phone goes from `offline` to `unauthorized` to `device`.
  The watcher emits `adb.updated` only when the parsed status differs from the one it holds.
- **Tests.** The watcher takes the port, the adb path and the start function as options. Its tests run a fake adb
  server on a free port and never start the real one.

### The test seam

When `fixed-adb.json` exists beside the database, the watcher never connects to adb and never starts its server. It
reads the file every 2 s, as `fixed-usage.json` is read:

```json
{ "found": true, "lines": ["R5CT1234ABC device product:o1s model:SM_G991B transport_id:1"] }
```

The lines go through the same parser as adb's own. `found` defaults to true. An optional `error` string stands for a
server that doesn't answer, and defaults to null. A file that doesn't parse gives `found: true`, no devices, and
`error` naming the file. The file's status is always `settled`.

### The route and the event

- `GET /api/adb` answers the held `AdbStatus` and starts nothing. Without a watcher (as in `createApp` tests) it
  answers `{ found: false, settled: true, devices: [], error: null }`.
- The guard in `security.ts` answers 403 to a phone on `/api/adb*`, beside `isRestartPath`. The route checks again,
  as `routes/restart.ts` does: "The phone's adb status is on your desktop."
- `{ type: "adb.updated" }` joins `HiveEvent`, with no body. It joins the Notifier's `QUIET_EVENTS`, so a plug-in
  never recomputes Home's notifications.

### The words (`packages/shared/src/adb.ts`)

`adbLabel(status)` gives the item's words:

| Devices | Label |
| --- | --- |
| `error` set | adb not answering |
| none | No phone |
| one, USB | Phone · USB |
| one, Wireless | Phone · Wireless |
| one, Emulator | Emulator |
| one, state not `device` | the same, then ` · ` and adb's state: "Phone · USB · unauthorized" |
| two or more | "2 phones", "3 phones" |

`adbLines(status)` gives the tooltip, one line per device: the model (or the serial when adb gives no model),
"USB", "Wireless" or "Emulator", and the state when it isn't `device`. For example "Pixel 7 · Wireless · offline".
With no device the line is "adb lists no device." With `error` set, the line is "adb's server doesn't answer: "
and the reason.

Every state but `device` shows as adb's word: `unauthorized`, `offline`, `authorizing`, `connecting`, `recovery`,
`sideload` and `bootloader` alike.

### The adb item (`packages/frontend/src/components/AdbItem.tsx`)

- **Its place.** `Header.tsx` draws it in the `.wide` span after `UsageMeter`, before New idea. `.wide` already hides
  below 40rem. The item also draws nothing while `useRemote().remote` is true, since a paired phone held sideways is
  wider than 40rem.
- **Narrow windows.** From 40rem up to 94rem, the width where the usage meter drops its countdowns, the item is its
  icon alone. The label stays in the DOM, visually hidden, so it stays the item's name. The tooltip stays the same.
  From 688 to 711 px, with the session, week and Fable windows in the usage meter, the icon and its gap push the
  header onto a second row. The person accepted that band: hiding the item there would end "icon alone from 40rem".
- **Its state.** `AdbProvider` (`components/adb.tsx`) sits beside `UsageProvider` in `main.tsx`. It reads
  `GET /api/adb` at load, at each stream open and on `adb.updated`, with the same counter as `UsageProvider`, so an
  old answer never replaces a newer one. On a paired phone it reads nothing. The item draws nothing until
  `GET /api/adb` first answers, while `settled` is false, and while `found` is false.
- **Its look.** The icon, then the label, in `--color-text-secondary` and the usage meter's text size, centred on the
  header's line. No tint, no lamp, no `data-state`. The label's figure ("2") is plain text, as the header's other
  words are. The CSS module uses only role tokens, as the styling-rules test requires.
- **The icon.** `smartphone`, from the `kubai-icons` line catalogue, exported into `packages/frontend/src/icons/svg/`
  as `packages/frontend/src/icons/README.md` says, and mapped in `icons.json` as `navigation.adb`.

### Docs

The change brings CONCEPT.md's The Page (a "Phone" bullet beside Usage), `docs/DESIGN-PRINCIPLES.md` (the adb item
below 94rem joins the places where an icon stands alone), `docs/architecture/api.md` (the route and the
guard's exception), `docs/architecture/parts.md` (the watcher and its event),
`docs/architecture/project-structure.md` (the new `adb/` folder, and one more line icon in the count) and a changelog
entry,
`docs/changelog/2026-12-14-adb-phone-in-the-header.md`. PRODUCT.md doesn't describe the header, so it stays.

## Open questions

- **Q:** A phone on USB and over Wireless at once is two devices to adb. Does the item say "2 phones" then?
  **Default:** yes. The item counts what adb lists, and the tooltip shows the same model twice, once with "USB" and
  once with "Wireless".
- **Q:** With two or more devices, does the label name a device that is `unauthorized` or `offline`?
  **Default:** no. The label stays "2 phones", and that device's tooltip line carries the word.
- **Q:** Does the item go after the usage meter or before it? **Default:** after it, before New idea, so the usage
  meter keeps its place.

## Alternatives considered

- **Poll `adb devices -l` every 2 s.** Simple, but it starts about 43,000 processes a day. Also, an adb client of
  another version kills the running server, so the hive's adb and Android Studio's would restart each other's server
  every 2 s. Rejected.
- **Run `adb track-devices -l` as a child process.** On 2026-12-14 on Windows, no output reached a pipe within 4 s. It
  also has the version fight when it starts. Rejected.
- **Carry the status in the event's body.** One fetch less per change, but every paired phone's stream would then
  carry device serials and models it never shows. Rejected for the Restart and update pattern.
- **Hide the item, move the usage meter's breakpoints, or accept a second header row on a narrow window.** Rejected
  for the icon alone below 94rem.
- **Keep "No phone", or draw no item, while adb's server doesn't answer.** Rejected for the "adb not answering" label.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 1 chunk.** The lead first writes `packages/shared/src/adb.ts` (types and words) and
  `api.adb()`. Then it builds the watcher in `packages/backend/src/adb/`, the route, the guard, the event, the wiring
  in `server.ts`, the docs and the changelog. In parallel, a subagent builds the page side: `components/adb.tsx`,
  `components/AdbItem.tsx` with its CSS module and test, the `smartphone` icon and `icons.json`, and `Header.tsx`.
- **Opus 5.5 lead, Sonnet 5.5 for the page.** The adb protocol, the server start on Windows and the reconnects carry
  the risk. The item transcribes a settled type and settled words.

## Amendments

- 2026-12-14: The narrow-window check and Narrow windows now name 688 to 711 px, with the Fable window shown, as a band where the header takes a second row. The person chose to keep it as built over hiding the item below about 44.5rem.
