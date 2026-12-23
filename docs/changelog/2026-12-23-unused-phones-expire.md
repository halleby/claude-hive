# A paired phone you don't use for 90 days has to pair again

A lost or sold phone kept its way into the hive for 400 days after its last visit. Now 90 days without use end it: no
page, no mockup, no notification. Settings lists it as "Expired" with **Pair again**, and the phone says why it's out.

## Detail
- **Use is a visit,** what `last_seen_at` already recorded: a request with the phone's cookie. A notification that
  arrives isn't one, so a phone that only gets notifications expires too.
- **A phone with no last use the hive can read** has its 90 days from the hive's next start. One already unused for 90
  days when you upgrade expires at once.
- **Expiry is worked out, never stored,** so a clock that was wrong for a while signs nobody out for good. The push
  subscription is the exception: it's dropped, with one last status, so the phone's shade doesn't keep an old count.
  After pairing again, notifications are turned on again on the phone, as after Sign out all phones.
- **The same phone pairing again** replaces its expired row, by its old cookie. A phone that lost its cookie leaves the
  row behind.
- **Rejected:** a check in the notifier as well. It has its own clock, and the look every 30 s is soon enough.
