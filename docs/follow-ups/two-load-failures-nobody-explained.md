# Two tests failed once or twice under load for a cause nobody found

`src/push.attack.test.ts` "posts an oddly spelled endpoint only to the push service's own host, …" with `connect EACCES
127.0.0.1:60438`, once, and the frontend's `src/components/projectFilterContext.test.tsx` "clears a filter whose only
shown project went while the page was closed", with `['B', 'C']` stored where `[]` was expected, twice.

Surfaced by `2026-12-20-backend-tests-beside-three-suites`.
