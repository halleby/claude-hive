# Three tests failed once or twice under load for a cause nobody found

`src/push.attack.test.ts` "posts an oddly spelled endpoint only to the push service's own host, …" with `connect EACCES
127.0.0.1:60438`, once, and the frontend's `src/components/projectFilterContext.test.tsx` "clears a filter whose only
shown project went while the page was closed", with `['B', 'C']` stored where `[]` was expected, twice.

The frontend's `src/pages/MockupView.test.tsx` "shows the address's version, and remembers it", with `null` in
`localStorage` where `{ c1: 'b' }` was expected, twice in full runs on 2026-12-25 and -26. It reads the storage right
after the tab shows, without waiting. It passes alone, and passed in the next full run.

Surfaced by `2026-12-20-backend-tests-beside-three-suites`. The third by `2026-12-25-phone-menu-tiles-and-the-computers-load`.
