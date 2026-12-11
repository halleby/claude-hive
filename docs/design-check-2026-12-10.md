# Design check, 2026-12-10: nothing is left

The design check of every view, in all four skins, light and dark, on the desktop, at 900px and on a phone, found 186
things. The first round fixed the ten largest (`docs/changelog/2026-12-10-the-page-lines-up.md`), and the second round
the rest (`docs/changelog/2026-12-11-the-rest-of-the-design-check.md`). Four were not done, for a reason each:

- **M21** · *Phone, card.* One "All lanes" link instead of the ten stubs. Dropped: the coupon track stays.
- **F77** · *Header.* A bar for Fable's week. Stays as it is: `CONCEPT.md` says just "Fable 2%".
- **F32, F33** · *Home, Spec entries.* False: the check ran on a stand-in server that cut the spec's text. The hive doesn't.

The full list, with sizes and positions, is in this file's git history.
