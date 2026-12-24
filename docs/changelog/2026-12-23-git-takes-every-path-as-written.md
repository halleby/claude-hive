# Git takes every path as written

A file whose name git could read as a pattern, such as `app/[id]/page.tsx` or `:notes.md`, is now that one file in every
git call the hive makes. Before, a commit or a restore of `[id].tsx` could also take in `i.tsx` and `d.tsx`.

## Detail

- `GIT_LITERAL_PATHSPECS=1` is set only on calls that have paths. `git commit` never gets it, since a repo's own hooks
  inherit it and may use patterns; it gets `:(literal)` in front of the path. `git check-ignore` refuses to
  run with it, so it's left out: with it the hive took every ignored file for a tracked one, and the tester's changes to
  the local data stayed. `tester.test.ts` caught that before it landed.
- Literal paths can't say "all but this one", so `changedSince` leaves its excepted path out in code.
