# What the spec really says, before sign-off

The Spec lane now shows two short reads above the spec: the blind reviewer's retelling of it, and the spec's list of
points where it decides differently from the brief. A difference you haven't settled stops Review & sign off and
Send & sign off from signing off by themselves, and Sign off stays yours. History's Spec visit and the look-back show
both as at sign-off. This extends `2026-11-29-review-and-sign-off`, `2026-11-29-send-and-sign-off` and
`2026-12-23-small-cards-take-the-recommended-answers`.

## Detail
- The list is a section of the spec, `## Differences from the brief`, so the review gate's hash already ties it to the
  text you sign. `briefDifferences()` fails closed: a missing section or a malformed item stops the request, and the
  note tells you to press Sign off. Plain Sign off never reads the list.
- Rejected: a hive tool the spec writer calls, stored on the card. It needs its own hash and its own History copy.
- Rejected: a second reviewer turn that retells the spec after the fixes. It costs a Fable turn on every review. The
  "changed since" line says the same for nothing.
- Rejected: hiding the retelling once the spec changes. Most reviews have fixes, so it would rarely show.
- Rejected: the block as its own panel over the lane bar (Mockup version B). You picked A.
- Rejected: hive answers on a small card settle a difference. You chose that they never do.
- Rejected: exempting specs whose writer started before this change. That writer keeps the role file of its first turn
  and doesn't know the list's form, so Review & sign off stops with the note and Sign off is yours.
- Rejected: a change from `Why:` to `Settled:` alone keeping the review fresh. Agreeing in the chat changes nothing in
  the file. You settle a point by pressing Sign off.
- Rejected: freezing the list at the first sign-off. The keeper and the amender keep each `Spec:` line true to the
  body, and change nothing else in the list.
- `landedSpec()` and `droppedSpec()` compare their LF text with the stored hash as LF and as CRLF (`sameSpecText`),
  since `readSpec` hashes the raw bytes, which hold CRLF on Windows.
- Test fixture: `withResult()` in `packages/backend/src/testing.ts` now adds `## Differences from the brief` with
  `None.` to a spec without it, so existing tests that sign off by themselves still do. You agreed to this.
- Four assertions in `packages/backend/src/history.test.ts` now expect `retelling: null` on each non-amendment copy
  and `says: { retelling: null }` on its visit. You agreed to this edit.
- A look-back (History's Spec visit, the lane strip) at a list that doesn't parse shows the parser's error without
  "Read the spec, then press Sign off.": the spec is signed off already. The spec gives that line for every place.
- Not covered: no code checks a `Settled:` reason against the chats, and no code enforces the reviewer's read order.
