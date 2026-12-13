# Next has a page of its own, and Home no longer lists it

Next moved off Home onto a page at `/next`: a tab after Board, and in ☰ on a phone. The page lists every idea that
can start (Rank) and every suggestion (Scan), with no fold and no Show all. Home keeps only each project's "Next:"
line under its heading. Builds on `2026-12-12-up-next` and `2026-12-12-next-suggests-missing-work`.

## Detail
- Rejected: a short Next panel on Home, folded by default. A page of its own has room for every idea and suggestion,
  so nothing folds.
- Rejected: Rank and Scan as two tabs on the page. One page shows both lists, and one Rank again covers both.
- `hive.nextFolded` is left in browsers' storage, unread and harmless.
- Auto mode's switch also shows on a paired phone, on the Next page only. Settings keeps it desktop only. This
  diverges on purpose: the phone has no other way to reach the setting.
- A link from the Next page carries no Home state. A card opened from Next doesn't go back to Next or Home after a
  lane action.
- Verification: the browser look stubbed every `/api` read. Start, Rank again, Add, Decline and the Auto mode switch
  were checked in the tests only, never pressed against a running hive.
