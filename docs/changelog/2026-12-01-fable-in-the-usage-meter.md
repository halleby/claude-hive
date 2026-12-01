# The header's usage meter shows Fable's week

The meter now ends with Fable's weekly window as plain text, "Fable 2%", with no bar and no countdown, colored by the
server's severity like the others. Its hover text and aria-label include it. The Usage page is unchanged.

## Detail
- A usage window now carries `model`, the server's display name for the model a scoped window is for, left out when
  the scope names none. The meter picks Fable on `kind: "weekly_scoped"` and `model: "Fable"`, never on the label, as
  `UsageWindow` asks (`docs/changelog/2026-11-29-usage-meter.md`).
- The existing test in `usage/classify.test.ts` that checks a real read's windows now expects `model: "Fable"` on
  the Fable row, agreed with the user before it was changed.
- With neither a session nor a week, but a Fable window, the meter shows Fable alone, not "Usage".
- The countdowns now hide below 94rem (1,504px), up from 88rem (`2026-11-29-usage-meter-countdowns`). Fable adds about
  90px and stays at every width, and the 88rem point was worked out for Session and Week only: with a long Projects
  filter label, a ~1,440px window would have wrapped the header onto two lines. Rejected hiding Fable on narrow windows
  instead, since Fable was the point of the change. The countdowns stay in the hover text and on the Usage page. The
  Restyle card reworks the header, so the breakpoint is to be measured again once it's on main.
- A code review also flagged that the meter matches the model's display name exactly: if the server renames "Fable",
  the item disappears without a word, and the meter falls back to Session and Week.
- Checked in Chromium through Playwright on a scratch hive against a live `/usage` read: the read's Fable row came
  back with `model: "Fable"`, and the header showed "Session ▬ 3% · Week ▬ 46% · Fable 0%", Fable with no bar or
  countdown, and a "Fable 0% used, resets …" line in the hover text.
