# One write to main at a time

A landing's push, a rulebook's Save and a step's line on main take turns in each repo, so none of them finds main moved
under it by another. When only a Save or a step's line reached main while a landing's tests ran, the landing keeps their
result, where it used to run the whole suite again.

## Detail

- The lock covers the write, never the tests: a Save never waits for a suite.
- Only commits this hive made since it started count as its own. A restart, or a push from anywhere else, runs the tests
  again.
- A changed rulebook or a changelog line can't change a test's result in practice. A project whose tests read
  `docs/hive/rulebook.md` would be the exception.
