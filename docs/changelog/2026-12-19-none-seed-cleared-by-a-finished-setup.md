# A setup that ends done clears a none seed

A card whose setup failed got a `none` seed, and the seeder never ran in that start again, even after a later setup
ended done. `endSetup` now clears a `none` seed when a setup ends done. The seeder then runs before the next tester, or
at once in Try it through `openTryIt` (`docs/specs/2026-12-19-test-data-comes-once-a-late-setup-finish.md`).

## Detail

- Every `none` seed clears, whatever its reason. The seed stores only the reason's words, and a match on prose breaks
  when the words change. No field for the reason's kind was added.
- `data-unknown`: Prepare it again now seeds by itself in Try it. Its "Prepare it again, then Prepare test data again."
  still names a second press that is now needless. The Test data section was out of scope.
- `no-data` and `outside`: each setup that ends done stores a fresh `none` and repeats its "No test data:" note.
- A failed setup, a failed Prepare it again that keeps the earlier setup, and a setup the restart cut off clear nothing.
- A `ready` seed made stale by a Build that changes how the app stores its data stays. Prepare test data again covers it.
- Seen on "Way out for stopped cards" (`2026-12-16-way-out-for-stopped-cards`): its setup ended done 3 minutes after
  its `none` seed, and 3 Check rounds ran the tester on an empty hive.
