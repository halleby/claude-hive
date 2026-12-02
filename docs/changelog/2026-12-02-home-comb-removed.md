# Home's comb is gone: an empty Home is one still line again

With nothing waiting, Home shows one still line under a solid header, as it did before the comb. The comb, the
header's see-through mode and Settings' Animation switch are gone from the fork.

## Detail
- Revisits `empty-home-comb` and `home-comb-backdrop`, which put the comb in Home's list and then behind the window.
- Revisits `upstream-through-2fa3303`. Its "His token names stay" no longer covers `--color-comb-*` and `--comb-*`: the
  dark set no longer has the three comb names, and the comb's colour probes are gone.
- Revisits `moving-activity-line`. The Animation switch it kept as the comb's is gone; `useReducedMotion()` alone still
  stills the activity line.
- A future merge from upstream drops upstream's comb changes (the step in `.interface-design/system.md`, "After an
  upstream merge") but takes upstream's `7b6466b` (`silent-empty-home`), so the empty line kept here goes then.
- `useReducedMotion` stays in `components/animation.ts`. The file keeps its name, so upstream's changes to it conflict
  less at merge.
- Browsers keep a stale `hive.animation` localStorage key that nothing reads. Clearing it would be code kept for good
  to save a few bytes, so it stays.
- Deleted by hand, not with `git revert c4101dd 8146b8c`: those came in by merge `eec1e9f` and were restyled since, so
  a revert would conflict and take later work with them, such as Home's restyled error line.
