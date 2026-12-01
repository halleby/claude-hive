# Mobile view over Meshnet

Away from the desk you can't see or answer what the hive is waiting for: it answers only on 127.0.0.1, and its page
is laid out for a desktop window. This adds a **Remote access** switch in Settings, off by default. When it's on, the
hive also listens on this desktop's NordVPN Meshnet address, over https with a certificate from its own CA that each
phone trusts once, and only for a phone you've paired, with a one-time QR code or passphrase. And below 40rem (640px) the page takes a phone layout by itself: a header that keeps Home and New idea,
a Home you can sort **By status** or **By project** and answer from, and an Ideas page you can Start ideas from. On
localhost and on a desktop-width window nothing changes. The look is the approved mockup,
`docs/mockups/mobile-view-0f9098/index.html` (the phone in `phone.html`, the Settings panel in `settings.html`).

## Outcome

**What you get:**

- Settings › **Remote access**: a switch, off by default. When it's on, the panel shows the address to open on the
  phone (`https://<meshnet-ip>:<the hive's port>`), then **Trust the hive on the phone**: a QR code for the page that
  installs the hive's own certificate, once per phone, with the certificate's SHA-256 fingerprint. Then **Pair a
  phone**, with a QR code and a four-word passphrase that work once, for 10 minutes, the list of paired phones, and
  **Sign out all phones**. If Meshnet isn't up, it says so.
- A paired phone opens the hive laid out for its width. The header has Home with its count, New idea and ☰, which
  holds Board, Usage, the Projects filter and the version. Home has By status / By project, and from it you can answer
  questions, use Chat about this, press lane actions and open a mockup. From a project's Ideas page you can start
  ideas and add new ones.
- On localhost nothing changes: no pairing, with the switch on or off. A window wider than 40rem looks as it does today.
- ARCHITECTURE.md, CONCEPT.md and DESIGN-PRINCIPLES.md say that the phone may reach the hive over Meshnet, with
  pairing, while the switch is on.

**How to verify:**

Run the hive with its page built (`npm start`, or build the frontend first). A hive started with `npm run dev` in a
fresh worktree has no page to serve. Do the phone checks on a real phone, through the Meshnet address, never on
localhost at 390px: localhost shows neither the Trust page nor the hive's certificate, and its page has APIs the
Trust page's plain http lacks (see HTTPS and the Trust page).

- With the switch off, the Meshnet address doesn't load on the phone. Turn it on, and on a phone that doesn't trust
  the hive yet, open `http://<meshnet-ip>:<the hive's port>` (Settings' first QR code): it shows only "Trust the hive
  on this phone". Install the certificate, check that its fingerprint matches Settings, and trust it. Then
  `https://<meshnet-ip>:<the hive's port>` opens with no certificate warning, and shows only "Pair this phone". A LAN
  device gets nothing, either way: neither from `http://<lan-ip>:<the hive's port>`, nor from the Meshnet address
  after it routes that address to this desktop's LAN address.
- On a phone that trusts the hive, press Pair a phone and scan its code: the phone says "This phone is paired", and Go
  to Home lists the same entries as the desktop. Scan the same code from a second browser that trusts the hive: "This
  pairing link has been used, or it's more than 10 minutes old."
- On the phone at 390px, nothing scrolls sideways on Home, the Ideas page, the Pair page, or the ☰ and New idea sheets.
  Answer a question, press Accept on a Try it entry, use Chat about this on another, and open a Mockup entry's mockup,
  which shows with its styles. Switch to By project and reload: it stays. Start an idea from a project's Ideas page:
  the desktop shows the card in Refine.
- Press Sign out all phones: the phone's next tap shows "This phone was signed out on your desktop." Turn Meshnet off
  in NordVPN: within 30 s Settings says the phone can't reach the hive, and localhost keeps working.

## Key decisions

- **A second listener, bound to the Meshnet address only** (new). The 127.0.0.1 listener stays as it is. While the
  switch is on and Meshnet is up, a second listener serves the same Express app on the Meshnet IPv4 address and the
  hive's port, over https. On that one port, a connection whose first byte starts a TLS handshake goes to https, and
  any other to plain http, which hands out only the hive's certificate and the Trust page. It never binds `0.0.0.0`,
  so the Wi-Fi and LAN addresses are never bound. It also serves only peers
  whose own address is IPv4 in 100.64.0.0/10. macOS and Linux accept a packet for a local address on any interface,
  so on those systems the bind alone wouldn't keep out a LAN device that routes the Meshnet address to this desktop.
  Windows drops such a packet. That listener marks its own requests as remote before the app sees them. Nothing in a
  request, Host included, can make it count as local.
- **The phone reaches the hive over https, with the hive's own CA** (new). Over plain http, a network the phone joins
  off Meshnet could answer for the Meshnet address, take the phone's cookie, and leave a page in the hive's origin that
  runs with the real cookie once Meshnet is back. WireGuard doesn't cover that, and TLS does. So the hive makes its own
  CA, ECDSA P-256 for 10 years, with critical name constraints that permit only 100.64.0.0/10 and the DNS name
  `invalid`. A phone that trusts it therefore trusts it for Meshnet addresses and nothing else, even should its key
  leak. The CA signs a 397-day certificate for the Meshnet address, renewed when fewer than 30 days are left. Each
  phone installs and trusts the CA once, from the Trust page. The CA lives in its own file,
  `~/.claude-hive/remote-ca.json` beside the database, mode 0600, never in the database. It's made only when the file
  is missing, or when it has fewer than 30 days left, and a file that can't be read is never replaced. Node can't make
  certificates, so `remote/tls.ts` encodes them as DER itself, with no new dependency.
- **A paired phone carries a cookie, checked on every remote request** (new). A new `phones` table holds each phone's
  id, name, SHA-256 of its secret, mockup key and times. The cookie is `hive_phone_<port>=<id>.<secret>`, `HttpOnly`,
  `Secure`, `SameSite=Strict`, `Path=/`. `Secure` means a browser never sends it over plain http, so a network that
  answers for the Meshnet address off Meshnet never gets it. The port is in its name because browsers don't separate
  cookies by port. Your own hive and a card's Try it copy share the Meshnet address, and without the port pairing with
  one would overwrite the other's cookie. Without a valid cookie, a remote https request gets only the page's static
  files, the two pairing routes, and mockup reads that carry a paired phone's key. Plain http gets only the Trust page
  and the CA certificate. `/api/remote*` gets a 403, and every other remote request gets a 401. The Trust page runs on
  plain http, an insecure context, so the phone's way in must run without secure-context APIs (see HTTPS and the Trust
  page).
- **`localOnly` checks Host and Origin per listener** (extends). On loopback the check is today's. On Meshnet the Host
  must be `<meshnet-ip>:<port>`, and any Origin `https://<meshnet-ip>:<port>`, or `http://` over plain http. So a name
  that rebinds to the address is still refused. JSON-only bodies stay.
- **Pairing is one offer at a time, held in memory** (new). An offer holds a 128-bit link code and four words from a
  bundled list of 1,024 short words (40 bits). Either one pairs one phone, once, within 10 minutes. Five wrong tries end
  the offer, and a restart drops it. Pairing a new phone never signs out the ones already paired.
- **Remote access is managed only from localhost** (new). The `/api/remote` routes answer 403 to a phone. Their event,
  `remote.updated`, carries no body, and the Settings page refetches. So the passphrase never reaches a phone's event
  stream.
- **Over Meshnet, a mockup is read through a per-phone key in its path** (extends). A mockup page is served with CSP
  `sandbox`, so it runs in an opaque origin. Its own CSS, scripts and fonts are then cross-site requests, which never
  carry a `SameSite` cookie. Over Meshnet, `mockupHref` builds `/api/m/<mockupKey>/cards/:id/mockup/<path>`, and its
  relative links resolve under the same key. The key grants only reads of mockup files, over https only, and it ends
  with the phone's row.
- **The phone layout is a width breakpoint at 40rem, with no toggle** (extends). Every phone rule sits under
  `@media (max-width: 40rem)`, written out as the existing 60rem queries are. A `usePhoneWidth()` hook on `matchMedia`
  handles the one place where the structure differs, Home. The desktop rules aren't touched.
- **Home on a phone is its own component, built from today's data** (new). `PhoneHome` reads `useForYou()` and
  `useCardsInProgress()`, so it adds no backend route. **Working** lists the cards in progress that have no Home
  entry, so each card shows once. By status / By project is kept in this browser as `hive.homeBy`, like the Board's
  layout.
- **The QR code comes from `uqr`** (new dependency, frontend). `uqr` is a small ESM encoder with no dependencies. It
  returns the module grid, and a React SVG draws that grid with the `--color-qr-*` tokens, so no SVG string is
  injected into the page. Rejected: writing a QR encoder ourselves.

## Goals

- Answer what's waiting, and start or write ideas, from the phone, away from the desk.
- Keep the hive closed to everything but a phone you paired, over Meshnet, while you've chosen to open it.
- Keep the desktop exactly as it is.

## Non-goals

- The card page, Board, project chats, Sessions, Tokens, Usage, Settings and the other pages laid out for a phone. They
  open with the phone header, and their content may scroll sideways.
- Notifications on the phone. A phone's tab never counts as the page being in front (see Presence).
- Trying a card's app from the phone, access over the internet or any network other than Meshnet, opening the hive by
  its Meshnet name (`*.nord`), a certificate from a public CA, a PWA or native app, and setting up Meshnet itself.
- The dev setup: the Meshnet listener serves `packages/frontend/dist`, which `npm start` builds. Under `npm run dev`,
  the phone gets whatever build `dist` holds. A fresh worktree has none, so `createApp` serves no page and the phone
  gets nothing until the frontend is built.

## Design

### Finding the Meshnet address

`remote/meshnet.ts` reads `os.networkInterfaces()` and takes the IPv4 address in 100.64.0.0/10 on an interface whose
name contains `nordlynx` (case-insensitive). When such an interface is listed, only its address counts: a connected VPN
without Meshnet gives NordLynx a 10.x address, and then Meshnet isn't up, whatever other interface holds a
100.64.0.0/10 address. If no interface has that name, on any system, it takes the first 100.64.0.0/10 address it
finds. That's the case on macOS, where Meshnet sits on a `utun`. It's also the case on Windows or Linux whenever
NordLynx isn't listed, for example with NordVPN not running and Tailscale up. Then Tailscale's address is taken as
Meshnet's, and the hive's peers there reach only what an unpaired phone reaches: the page and the pairing routes. While the switch is on, the address is read at startup, every 30 s, and on **Check again**. When it changes,
appears or goes away, the listener is closed and, if there's an address, bound again, and `remote.updated` is sent. A
failed `listen` is kept as the panel's problem line, for example "Couldn't listen on 100.74.12.9:4317: <message>".

### The listener and the guard

`remote/access.ts` holds the `RemoteAccess` service: the switch (Setting `remoteAccess` = `{ on }`, false when the row
is missing), the Meshnet listener with its https and plain-http halves, the CA and the server certificate, the pairing
offer and the 30 s timer. `server.ts` builds it beside the notifier, and `createApp` takes it so the guard can ask for
the current address. The listener runs requests through the same Express app, tagged remote. Before that, it checks the
peer: a connection whose own address isn't IPv4 in 100.64.0.0/10 (an IPv4-mapped IPv6 address read as IPv4) is
destroyed when it connects, and again on each request, before a byte is answered. A connection that sends nothing for
30 s is dropped too.

`localOnly` in `security.ts` becomes:

- **Loopback request:** today's checks, unchanged. A Host naming the Meshnet address is refused here.
- **Remote request:** Host must name the Meshnet address and port, and any Origin too, with the scheme the request came
  over. A request with more than one Host header is refused. Then, in order:
  - `/api/remote*` is 403 for every phone, paired or not, before any cookie is read;
  - `GET`/`HEAD /hive-ca.crt` passes over http or https: the CA certificate, which is public, with `no-store`;
  - over plain http, a `GET` or `HEAD` outside `/api` passes, with `no-store`, so the page can show the Trust page.
    Everything else is 403 "Open the hive over https: https://<meshnet-ip>:<port>";
  - over https, the page's static files and `index.html` for any path outside `/api` pass;
  - `GET /api/pair` and `POST /api/pair` pass;
  - `GET`/`HEAD /api/m/:key/cards/:id/mockup/*` passes when the key is a paired phone's, with `Origin: null` allowed as
    for today's mockup route;
  - every other path needs a valid `hive_phone_<port>` cookie. The id's row must exist and the secret's hash must
    match, compared with `timingSafeEqual`. Without one the answer is 401 `{ error: "This phone isn't paired with the
    hive.", paired: false, signedOut }`. `signedOut` is true when the cookie names a phone that isn't in the table.

A valid request updates the phone's `lastSeenAt` at most once a minute, and renews the cookie's `Max-Age` (400 days,
the most a browser keeps) at the same time. So a phone that's used stays signed in.

### Pairing

`POST /api/remote/pairing` makes the offer: a link `https://<ip>:<port>/pair/<code>` and a passphrase. It replaces any
offer already open, and is refused while there's no address. `DELETE /api/remote/pairing` cancels it.

`POST /api/pair` takes `{ code }` or `{ passphrase }` and is accepted only from the Meshnet listener, over https. A passphrase is
lowercased, and runs of spaces and hyphens become one space. On a match, the hive inserts a `phones` row, sets the
cookie, ends the offer, sends `remote.updated`, and answers `{ paired: true, mockupKey }`. The phone is named from its
User-Agent ("iPhone · Safari", "Android · Chrome", else "A phone"). A miss counts toward the offer's five tries and
answers 400:

- a link: "This pairing link has been used, or it's more than 10 minutes old."
- a passphrase: "That passphrase doesn't match, or it's more than 10 minutes old. Press Pair a phone on your desktop
  for a new one."

The word list is a file in `remote/`, 1,024 short, common, unambiguous English words, with no new dependency.

### Signing out

**Sign out all phones** (`DELETE /api/remote/phones`) deletes every `phones` row and destroys the Meshnet listener's
open sockets, so the phones' event streams end at once. Turning the switch off (`PATCH /api/remote { on: false }`)
closes the listener and does the same, and drops the offer. A phone that comes back with its old cookie gets
`signedOut: true`.

### Desktop routes

| Route | What it does |
| --- | --- |
| `GET /api/remote` | `RemoteInfo`: `on`, `address` (the https URL to open, or null), `problem`, `pairing` (`link`, `passphrase`, `expiresAt`, or null), `certificate` (`url`, the plain-http page that installs the CA, and `fingerprint`, its SHA-256 as `AB:CD:…`; null while the listener isn't up), `phones` (`id`, `name`, `pairedAt`, `lastSeenAt`) |
| `PATCH /api/remote` | `{ on }` |
| `POST /api/remote/check` | Read the Meshnet address now |
| `POST /api/remote/pairing` · `DELETE` | Open a pairing offer, or cancel it |
| `DELETE /api/remote/phones` | Sign out all phones |
| `GET /api/pair` | On Meshnet: `{ remote: true, paired, signedOut, mockupKey? }`. Answers on any listener |
| `POST /api/pair` | `{ code }` or `{ passphrase }`; Meshnet only, over https |
| `GET /hive-ca.crt` | On the Meshnet address only, over http or https: the CA certificate, for a phone to install |

### Presence

The notifier reads presence to stay quiet while the page is in front, and keeps the page's Origin to build links. A
remote request never feeds either one. `GET /api/events?tab=` from a phone opens no presence tab. `POST /api/presence`
from a phone answers `{ ok: true }` and records nothing. Without this, a phone in front would silence the desktop's
notifications, and their links would point at the Meshnet address.

### Settings: Remote access

A new panel, `components/settings/RemoteAccessPanel.tsx`, sits between Theme and the notification panels, as
`settings.html` shows. It reads `GET /api/remote` and refetches on `remote.updated` and when the stream reopens.

- **Switch:** "Let your phone in over Meshnet", with the mockup's description. Off, it shows "Off: the hive answers
  only on this desktop."
- **Status:** "✓ Meshnet is up. Open this on your phone:", then the https address and **Copy**. Under it, one note: "If the
  phone can't open it, check that this desktop's firewall lets Node accept connections, and that NordVPN lets the
  phone reach this device." Windows asks the first time the hive listens. When the address is missing: "Meshnet isn't
  up, so your phone can't reach the hive. The hive still runs here, on localhost…", with **Check again**. A `problem`
  shows here in the same way.
- **Trust the hive on the phone:** shown while the listener is up, before Pair a phone. "Once per phone, before you
  pair it.": a QR code for the plain-http page that installs the CA (`certificate.url`), that address as text, and the
  CA's SHA-256 fingerprint to check on the phone before trusting it.
- **Pair a phone:** greyed while Meshnet is down, with the reason line "Pair a phone: Meshnet isn't up." While an offer
  is open it shows the QR code (`components/settings/QrCode.tsx`, `uqr` encoding the link), the passphrase, the link
  as text, a countdown to `expiresAt`, and **Cancel**. The offer closes by itself when it's used or runs out.
- **Paired phones:** each with "Paired <time> · last seen <ago>", or "No phone is paired yet."
- **Sign out all phones:** greyed with no phone, and with the reason line "Sign out all phones: no phone is paired."
  Pressing it asks first: "Sign out all phones? Each one has to pair again before it gets back in."
- **Last line:** "Turning Remote access off signs out every paired phone too."

When Settings is opened over Meshnet, the panel shows only "Remote access is managed on your desktop." The ☰ menu's
Settings note becomes "Theme, notifications and remote access", on the desktop too.

### The phone's way in

`RemoteGate` (`components/remote.tsx`) wraps the routes inside `BrowserRouter`, above the providers that call the API.

- **On a loopback hostname** (`localhost`, `127.0.0.1`, `[::1]`), it renders the app at once and asks nothing. That's
  how the desktop stays unchanged.
- **On any other hostname over plain http,** it shows only the Trust page (`Trust` in `pages/Pair.tsx`) and asks the
  hive nothing, since the API answers only over https. The page says "Trust the hive on this phone", gives the steps to
  install and trust the certificate on an iPhone and on Android, and asks you to check its fingerprint against
  Settings. Then it offers **Download the certificate** (`/hive-ca.crt`) and **Open the hive**, which opens the same
  path over https, so a pairing link opened over http still pairs.
- **On any other hostname over https,** it first reads `GET /api/pair`:
  - Paired: the app, with `useRemote()` giving `{ remote: true, mockupKey }`.
  - Not paired: only `pages/Pair.tsx`, at any path. The page has the brand, then "Pair this phone" with the
    not-paired or signed-out lead text and a passphrase field (16px text, no autocapitalize or spellcheck), then
    **Pair**.
  - At `/pair/<code>`: the gate posts the code at once and shows "This phone is paired" with **Go to Home**, or the
    link-used error above the passphrase field.
- **A later sign-out:** a 401 with `paired: false` from any API call (`api/client.ts`), or an event stream that fails
  to reopen, makes the gate read `GET /api/pair` again.
- **Only an answer from the hive changes the gate.** `paired: false` shows the Pair page, with the signed-out text when
  `signedOut` is true. A read that fails changes nothing on screen. On the first load, with nothing on screen yet, the
  gate shows only that line. The cause is often the phone waking before Meshnet reconnects, the desktop asleep, the
  hive restarting, or the switch turned off, which closes the listener so the phone can't be told `signedOut`. In each
  case the gate shows "Can't reach the hive. Check that Meshnet is on, on this phone and on your desktop." It tries
  again when the event stream reopens, or when the page comes back to the front. So a phone that's still paired never
  lands on "Pair this phone" just because the hive was out of reach.

Over Meshnet, two links change, by `useRemote()` and not by width:

- **Try it:** the entry's `AppLine` shows "The app runs on your desktop, at `localhost:5213`." in place of the link.
- **Mockups:** `mockupHref` builds the keyed path, so Home's Open the mockup and the card page's frame both work. A
  Claude Design link opens as it is.

### HTTPS and the Trust page

The phone's hive runs on `https://<meshnet-ip>:<port>`, a secure context once the phone trusts the hive's CA. Before
that, the phone opens `http://<meshnet-ip>:<port>`, where the same bundle loads and shows the Trust page. Plain http
isn't a secure context (only https and localhost are), so the code that runs there must do without APIs that exist
only in one, even though the same bundle works on localhost at any width.

- **`TAB_ID`** in `api/events.ts` is built from `crypto.getRandomValues`, which works over http. It used to call
  `crypto.randomUUID()` when the module loads, which would throw before anything renders and leave the Trust page
  blank.
- **Every `navigator.clipboard` call is guarded,** as `SessionHeading.tsx` already does. `CardTitle.tsx`'s copy of the
  worktree path is guarded too. Where the clipboard is missing, the call says it couldn't copy and doesn't throw.
- **New code on the phone's way in uses no secure-context API.** That covers the gate, the Trust and Pair pages and
  `PhoneHome`.

### The page at phone width

Everything below holds under 40rem only. Between 40rem and 60rem, Home stays as it is today: the list, with the column
hidden.

- **Header** (`Header`, `HeaderMenu`). It sticks to the top. It keeps the hive mark (the name is hidden), Home with its
  count, New idea and ☰. The Board link, `ProjectFilter`, the version and `UsageMeter` are hidden.
- **☰ on a phone** opens with a section the desktop never shows: Board, Usage (the meter's windows with their resets,
  linking to the Usage page), "Projects shown" (All projects and each project as checkboxes, on the Projects filter's
  context), and the version. Projects, Role prompts and Settings follow.
- **Sheets:** ☰ and New idea open across the phone's width, under the header, over a scrim (`--color-scrim`). A tap on
  the scrim or Escape closes them. In New idea, the Add and Cancel buttons fill the row.
- **Targets and fields:** every `Button` (compact, plain, small and segmented) is `--target-touch` (44px) tall, in
  `--text-base`. So are the header's Home link and ☰, the sheets' rows, the mini tiles, Delete on the Ideas page, and
  the Pair and Trust pages' field and links. The desktop keeps `--target-min`, which the Instrument look sets to 32px.
  Every text field is in
  `--text-input-touch` (16px), so iOS doesn't zoom: `TextBox`, the question's own-words field, Add an idea, New idea's
  fields, the passphrase.
- **Home** (`components/PhoneHome.tsx`, rendered by `ForYou.tsx` when `usePhoneWidth()` is true, in place of the column
  and the list). At the top, a By status / By project pair, pressed buttons like the Board's layout switch.
  - **By status:**
    - **Needs you**, with its count: the entries, oldest first, or "Nothing is waiting for you. Everything is running
      on its own."
    - **Working**, with its count: `MiniTile`s, or "Nothing is working right now."
    - **Projects:** each shown project's `HomeProjectHeading`, with Chat (●) and Ideas (n).
  - **By project:** each shown project in board order. Under its heading come its entries, then its tiles, or "Nothing
    in progress." when it has neither.
- **The project mark:** on a phone, an entry's top line and a mini tile's first line show the card's project small, as
  its dot and name. By project hides it, since the heading above says it.
- **An entry** (`ForYouEntry`). The tag, the project mark and the age are on the top line. The title gets a line of its
  own, larger, without today's "project ·" prefix. The lane-action buttons and the Open link share the width.
- **A question** (`PendingCard`). Each option is a full-width row with its description inside it. The separate list of
  descriptions is hidden, and Recommended sits above its option. Send, Send & sign off and Chat about this wrap in one
  row. On the desktop the in-button descriptions are hidden, so it looks as it does today.
- **Ideas page.** It has the phone's padding. Start and Edit fill the row, Delete is a full target, and Add an idea
  opens the New idea sheet.

**New tokens** in `tokens.css`, in the light `:root` only: `--text-input-touch` (16px), `--target-touch` (44px),
`--color-scrim`, `--color-qr-fg` and `--color-qr-bg`, `--qr-size`, `--pair-width` and `--address-max-width`. The
sizes keep the mockup's values. None has a dark value, because `styles/tokens.test.ts` lets the dark theme redefine
only the primitives and a fixed list of role tokens. So `--color-scrim` is one value, `rgba(0, 0, 0, 0.4)`, that dims a
light page and a dark one alike. The QR colours are dark on white in both themes anyway, so a camera reads them.
`PHONE_QUERY = "(max-width: 40rem)"` lives once in `components/phone.ts`.

### Docs

- **`ARCHITECTURE.md`:**
  - a Remote access row in the parts table, and `remote/` in the structure;
  - the new routes, `/hive-ca.crt` included, the `Phone` table, Setting `remoteAccess`, and `remote-ca.json` in the
    runtime data;
  - the Tech Stack's Hosting line, and "must never be reachable from the network", which becomes: 127.0.0.1, plus the
    Meshnet address for paired phones while the switch is on, over https with the hive's own CA.
- **`CONCEPT.md`:** Out of scope keeps other devices out, except a paired phone over Meshnet. The Page describes Home
  on a phone and Settings' Remote access.
- **`DESIGN-PRINCIPLES.md`:** a short "Phone width" section with the 40rem rule, 44px targets, 16px fields, the phone
  header, no layout toggle, and no secure-context API on the phone's way in.
- **The changelog:** `docs/changelog/2026-12-01-phone-over-meshnet.md`.
- **`server.ts`:** its header comment.

## Open questions

- **Q:** Another 100.64.0.0/10 interface is also up (Tailscale), with no NordLynx interface listed to tell them apart:
  on macOS always, and on Windows or Linux while NordVPN isn't running. Which address wins? **Default:** the first one
  found, on every system. The address shown in Settings makes a wrong pick visible. Telling Meshnet apart there waits
  until it happens.
- **Q:** Should a paired phone see the paired-phone list, or sign itself out? **Default:** no. Remote access is managed
  only on the desktop.
- **Q:** Should a phone in front quiet the desktop's notifications? **Default:** no. A phone never counts as present.
- **Q:** Is five wrong tries per offer right? **Default:** yes. The offer ends, and the desktop presses Pair a phone
  again.

## Alternatives considered

- **Bind `0.0.0.0` and allow only 100.64.0.0/10 clients.** That's one listener, but it opens every interface to the
  connection, and a filter slip exposes the LAN. Binding the Meshnet address keeps the LAN addresses unbound. That
  alone keeps the LAN out only on Windows, so the listener also checks its peers, and a slip in either still leaves the
  other.
- **Plain http inside Meshnet's WireGuard tunnel.** It was the first design, chosen because the phone wouldn't have
  to trust a certificate first. Dropped after the build's review. While the phone is off Meshnet, whoever answers for
  the Meshnet address on its network got the cookie, and could leave a cached page in the hive's origin that ran with
  the real cookie once Meshnet was back. WireGuard doesn't cover that, and only TLS does. You chose to change the code.
- **A bearer token in `localStorage`.** Any script on the page could read it, and `EventSource` can't send headers. An
  `HttpOnly` cookie covers the event stream and keeps the secret out of reach.
- **Exempting mockup reads from pairing on Meshnet.** Any Meshnet peer could then read a card's mockup by guessing its
  id. A per-phone key costs one column.
- **A layout toggle.** The brief settled it: the width decides.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead, 2 chunks, then an adversarial review.**
  - **The lead** builds the server side first, since it carries the security risk: `backend/src/remote/` (the
    address, the listener, the CA and certificates in `tls.ts`, pairing, the word list), the guard in `security.ts`,
    the `phones` table, the routes and the
    shared types. It also settles `useRemote()`'s shape.
  - **Then two chunks in parallel.**
    - Phone layout: `Header`, `HeaderMenu`, `NewIdea`, `PhoneHome`, `ForYouEntry` (with the remote `AppLine`),
      `PendingCard`, the Ideas page, `Button`, `phone.ts` and the tokens, from the mockup.
    - The way in: `RemoteAccessPanel` with its trust step, `QrCode`, `RemoteGate` with the Trust and Pair pages, the
      keyed `mockupHref`, and the secure-context fixes in `api/events.ts` and `CardTitle.tsx`.
  - **Last,** a fresh agent attacks the guard and pairing: a remote request reaching data without a cookie, a Host or
    Origin bypass, the LAN reaching the hive, secrets in events. The lead then integrates and writes the docs.
- **Models:** Opus 5.5 lead, Sonnet 5.5 for both chunks, Fable 5.2 for the review. The chunks transcribe a settled API
  and mockup. The review is where a missed hole means a Meshnet peer gets full access.

## Amendments

- 2026-12-01: The Meshnet listener also serves only peers whose own address is in 100.64.0.0/10, and the LAN check covers a LAN device that routes the Meshnet address to the desktop. Binding the Meshnet address alone keeps the LAN out only on Windows; macOS and Linux accept a packet for a local address on any interface.
- 2026-12-01: Finding the Meshnet address says that when a NordLynx interface is listed only its address counts, and that the fallback to the first 100.64.0.0/10 address applies on every system, Tailscale on Windows included; the open question says the same. The build applies the rule everywhere, and "as on macOS" read as a restriction the rule never had.
- 2026-12-01: The phone reaches the hive over https, with a certificate from the hive's own CA (critical name constraints to 100.64.0.0/10, kept in `~/.claude-hive/remote-ca.json`), which each phone trusts once from a Trust page served over plain http on the same port with `/hive-ca.crt`; Settings gains a Trust step with the CA's fingerprint, `RemoteInfo` gains `certificate`, the cookie is `Secure`, and the Outcome, Key decisions, guard, routes, way in, How to verify and Alternatives considered say so. You chose to change the code after the review showed plain http let a network off Meshnet take the cookie and plant a page.
- 2026-12-01: On a phone every Button kind, the header's Home link and ☰, the sheets' rows and the Pair and Trust pages' targets use a new `--target-touch` (44px). Main's Instrument restyle set `--target-min` to 32px, so the spec's phone rule no longer gave 44px targets.
- 2026-12-01: The new tokens have no dark values: `--color-scrim` is one `rgba(0, 0, 0, 0.4)` for both themes, and the QR colours were the same in both anyway. Main's `styles/tokens.test.ts` lets the dark theme redefine only primitives and a fixed list of role tokens.
