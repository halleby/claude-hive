# Each How-to-verify bullet says who checks it

The spec writer ends every How-to-verify bullet with "Checked by: the tester.", "a test." or "you." The tester gets only
its own, so it no longer reports "can't verify" for a race, a time limit or your phone. The reviewer finds the test of
each "a test" bullet, and a missing one is a bug. Try it's guide lists your own first, then what the tester passed, then
what tests check.

## Detail

- A bullet that doesn't say is the tester's, so older specs read as before.
- The words are part of the bullet: its tick key and the page show them. Leaving them out of the page was rejected, since
  the spec and the guide would then show two versions of one bullet.
- Tests count as having checked a bullet only once a Check round is kept. With Check left out, the bullet is yours.
- The spec format in `~/.claude/skills/spec-format/` doesn't know these words. The blind reviewer's own instructions say
  they're the hive's.
