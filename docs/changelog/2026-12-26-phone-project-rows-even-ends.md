# The phone's project rows have the same space at both ends

On the phone's By project, the project's mark now stands 16px from the panel's left edge and the bulb 16px from its
right edge. They stood 12px and 39px in. The ideas number moved to the bulb's left, so a row with no number no longer
leaves a hole after the bulb. Chat and the bulb stand about 33px apart on every row, with or without a number.

## Detail
- Asked for by the owner on 2026-12-26, from a screenshot of a real phone. Follows `2026-12-25-phone-projects-in-one-panel`.
- **The space is measured to what you see,** not to the icon's box: the bulb's drawing is about 5px narrower than its box
  on either side, so the row's right padding is smaller than its left.
- **The number's slot stays two figures wide,** so the chat icon keeps one place on every row. Chat's 44px target
  reaches out to the left of its icon, not to both sides, so the slot is all that parts the two icons: 33px (35px in
  Hyperlegible, whose figures are wider), where a first try that centred the target left 44px and read as a hole on a
  row with no number.
- **Rejected dropping the slot where a row has no number:** the bulb or the chat icon would then move from row to row.
- The folder card, and the entries and cards in By project, take the same 16px (`--entry-box-padding-inline`). By status's
  entries keep 12px.
- **A lit Chat box ends 4px sooner,** so a two-figure number doesn't touch it when a chat asks.
