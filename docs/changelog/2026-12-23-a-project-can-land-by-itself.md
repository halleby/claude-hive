# A project can land by itself

A new switch in a project's row on Projects, **Land by itself**, lands its cards without Land on main: after your Accept,
or after a Check that passed on a card that skips Try it. It is off for every project until you turn it on.

## Detail

- It runs `Hive.land`, so the queue, the tests on the squash and the push are the same as after a press.
- The card waits for you, with a note that says why, when Land on main would ask first or be refused: a step still owed,
  a setup that didn't finish, uncommitted work, commits your main hasn't pushed. It also waits when the card changes what
  later sessions follow (`2026-12-23-a-landing-names-changed-instructions`).
- In a repo with a remote it pushes to `origin`. The switch is then your ask for that push.
- A landing that fails stays in Ship with its usual line. Nothing retries it by itself.
- `Hive.landSoon` is called wherever a card enters Ship, and lands once the move is over (`landsAfterMove`), since `land`
  refuses a card that is moving.
