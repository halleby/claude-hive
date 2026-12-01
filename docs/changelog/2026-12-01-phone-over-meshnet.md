# A paired phone reaches the hive over Meshnet, and the page has a phone layout

Settings › Remote access, off by default, makes the hive also listen on this desktop's NordVPN Meshnet address, over
https with a certificate from its own CA, which each phone trusts once, for phones paired with a one-time QR code or
four-word passphrase. Below 40rem the page takes a phone layout by itself: the phone header, Home By status or By
project, and the Ideas page. Localhost and wide windows are unchanged.
Spec: `docs/specs/2026-12-01-mobile-view-over-meshnet.md`.

## Detail
- Rejected: binding `0.0.0.0` and filtering clients to 100.64.0.0/10. One slip in the filter exposes the LAN; a second
  listener bound to the Meshnet address keeps the LAN addresses unbound, and it also serves only peers in
  100.64.0.0/10. `RemoteAccess.listen` refuses `0.0.0.0` and `::` even through its test seam.
- HTTPS was first rejected (every phone has to trust a certificate first; WireGuard already encrypts the link) and the
  phone ran on plain http. An adversarial review then showed plain http's real cost: while the phone is off Meshnet,
  whoever answers for `http://<meshnet-ip>:<port>` on its network gets the cookie from an open tab's reconnects, and can
  have the browser cache a page in the hive's origin that runs with the real cookie once Meshnet is back. Only TLS
  closes that, and the person chose to change the code. Built: https with the hive's own CA, which the phone installs
  and trusts once (iPhone: a profile, then Certificate Trust Settings; Android: a CA certificate). Rejected with it:
  tapping through a self-signed certificate's warning (an attacker's certificate warns the same way, and Chrome forgets
  the exception after about a week), and narrowing plain http by tying the cookie to the phone's address (a poisoned
  cached page still runs with the real cookie).
- The certificates are encoded by hand in `remote/tls.ts` on `node:crypto` (ECDSA P-256), with no new dependency:
  Node can parse certificates but not make them. The server certificate names the Meshnet IPv4 address, lasts 397 days
  (Apple refuses more than 825), is made again when the address changes and renewed in place 30 days before it runs out.
  The CA lasts 10 years and survives restarts, sign-outs and switching off, so a phone trusts it once. Only a missing
  file makes a new one, or a CA within 30 days of its end: a file that can't be read (busy, locked, damaged) or a CA
  that doesn't hold together is kept as it is, and the listener doesn't start, with why as Settings' problem line.
  The file is written beside itself and moved into place, so a crash never leaves half of it, and the CA is read once
  and held: Settings' fingerprint and `/hive-ca.crt` are always the CA that signed the running listener's certificate.
- The CA's name constraints are critical, as RFC 5280 asks: they permit only 100.64.0.0/10 and the reserved DNS name
  `invalid`, so a phone that trusts the CA trusts it for Meshnet addresses and nothing else, should its key leak. A
  client that can't enforce them refuses the CA instead of trusting it for everything. The CA and its key live in
  `~/.claude-hive/remote-ca.json`, mode 0600, never in `hive.db`, whose default mode lets other local users read it.
- One port for both: the listener reads each connection's first byte; a TLS handshake goes to the https server, anything
  else to a plain http server that hands out only the page (the Trust page, by the gate, with no request made) and
  `/hive-ca.crt`. The API, pairing and the cookie are https only, and the cookie is `Secure`, `HttpOnly`,
  `SameSite=Strict`, `hive_phone_<port>`; the port is in the name because browsers don't separate cookies by port.
- Rejected: a bearer token in `localStorage` (readable by any script, and `EventSource` can't send it).
- Rejected: exempting mockup reads from pairing. Any Meshnet peer could read a card's mockup by its id. A per-phone
  key in the path, `/api/m/<key>/cards/:id/mockup/…`, grants mockup reads only, and ends with the phone's row.
- Still binds: the Trust page runs on plain http, before the phone trusts the hive, so code on the phone's way in uses
  no secure-context API: no `crypto.randomUUID` (events.ts's `TAB_ID` comes from `getRandomValues`), and every
  `navigator.clipboard` call is guarded.
- Still binds: Express routes case-insensitively and doesn't decode or resolve dot segments before matching, so the
  guard classifies what it refuses broadly (decoded, any case, repeated slashes as one) and matches what it lets
  through without a cookie narrowly, on the raw path. A change to how the app mounts `/api` must keep the two agreeing.
- The adversarial review (`packages/backend/src/remote.attack.test.ts`, 42 attacks kept as regression guards, now
  sent over TLS) also found three holes, closed: the address fell back to another interface's 100.64.0.0/10
  (Tailscale's, a carrier NAT's) when NordLynx was there without a Meshnet address; the listener served any peer that
  could route to the Meshnet address, which on macOS and Linux includes the LAN; and an unpaired peer's malformed JSON
  got a 500 that logged its body (body-parser errors now answer 4xx and aren't logged). Sign out all phones also drops
  an open offer, a request with two Host headers is refused, and the bind address must be one IPv4 address.
- Still unguarded: any other service on the desktop's Meshnet address (a Try it copy of the hive with its own Remote
  access on) receives the cookie, since cookies don't separate by port, and any Meshnet peer can end an offer with
  five junk tries.
- A request is remote only because it arrived on the Meshnet listener: the listener adds it to a module-private
  `WeakSet` before the app sees it. No header, Host included, can make a request count as local or remote.
- A phone never counts as the page in front, and its Origin never becomes the notifications' links: its
  `/api/events?tab=` opens no tab and its `POST /api/presence` records nothing.
- Known gap: with Tailscale or another 100.64.0.0/10 interface up and no interface named NordLynx (on macOS, where
  Meshnet is a `utun`, and on Windows or Linux while NordVPN isn't running), the first such address wins. The address
  shown in Settings makes a wrong pick visible.
- Known gap: the Meshnet listener serves `packages/frontend/dist`. Under `npm run dev` the phone gets whatever build
  `dist` holds, and a fresh worktree has none.
- Known gap: on Windows, the first listen on the Meshnet address raises Windows Defender Firewall's prompt for Node;
  Settings' firewall note points at it.
- After main's Instrument restyle set `--target-min` to 32px, the phone's 44px targets moved to their own token,
  `--target-touch`. The scrim has one value for both themes (black at 40%), since the dark theme now overrides only
  the role tokens `styles/tokens.test.ts` lists; the pairing code's colors were the same in both anyway.
- Phone-only parts (☰'s phone section, the scrims, PendingCard's in-button descriptions, the project mark) are rendered
  by `usePhoneWidth()` rather than hidden with CSS, so the desktop's DOM, and the tests that read it, stay as they were.
- Not verified here: everything on a real phone over Meshnet (the spec's How-to-verify bullets), and in particular
  that an iPhone and Android's Chrome accept the hive's CA with its critical name constraints and the IP-address
  certificate. OpenSSL does, in `remote/tls.test.ts`, and refuses a certificate the CA signs for a LAN address. Nor the
  Remote access panel's "on" states in the running app: this machine has a live NordLynx address, so turning the
  switch on in a scratch hive would have opened a real listener on Meshnet; those states are covered by
  `remote.test.ts` and `RemoteAccessPanel.test.tsx`. Checked in Chromium on scratch data: at 1440px Home, Board, a card
  page and Settings look as before; at 390px Home (both groupings, and By project after a reload), the Ideas page and
  the ☰ and New idea sheets don't scroll sideways, the sheets close on Escape and on a scrim tap, and the console is
  clean.
