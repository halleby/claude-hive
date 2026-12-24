# The spec's review starts by itself

The first time the spec writer ends its turn saying the spec is ready, the blind review starts at once. You no longer
come back to a finished spec only to press Review. Sign off stays yours.

## Detail

- Only the first review of a spec starts by itself: `Card.reviewedSpecHash` is null then. After a change you ask for on a
  reviewed spec you press Review, so a talk with several small changes doesn't cost a review for each.
- A Back to Spec and a new spec clear the hash, so their first `ready` starts a review again. An amendment keeps its own
  rule: the spec writer decides whether it needs one.
- It starts before the card settles, so the card stays ▶ working and Home sends no "Spec ready" first.
- A turn that says `waiting`, or nothing, starts none (`2026-11-30-talk-lane-ready-or-waiting`).
- Review & sign off is still a press. Rejected: signing off by itself after a review with no question, since sign-off is
  where the person lets go.
