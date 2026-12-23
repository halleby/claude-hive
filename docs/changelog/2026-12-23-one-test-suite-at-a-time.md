# One full test suite at a time across the hive

A landing's test run and the ones developers and reviewers start take turns now, as worktree setups do. Two full suites
beside each other made both slower, until tests that pass alone failed on their time limits and landings had to be tried
again. Developers and reviewers run the whole suite with a new tool, `run_tests`, and single test files themselves.

## Detail

- A landing goes before the sessions' runs that wait, since it holds its project's main. It never cuts a running one off.
- The time limit counts from the run's own start. A run stopped while it waits never starts, and a session's run ends
  with the turn that asked for it.
- `run_tests` answers within 4.5 minutes, with the result or "Still running", and is called again to go on waiting. One
  long call would leave the session's prompt cache to go cold, and look stuck.
- The instructions ask for `run_tests`; nothing stops a session that runs the whole suite in Bash anyway. A project with no
  test command in its setup runs its tests itself, as before.
- The tests of your own sessions and of other tools on the machine aren't in the queue.
