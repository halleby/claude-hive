# Refine's Good buttons fit on one row

The recommended Good no longer carries "(Recommended)" in its button. The line under the buttons says "Recommended: on
to Mockup." or "Recommended: skip to Spec.", on the card page and on Home's closed row. The recommended one is still
first and the main button.

## Detail

- `LaneActionState.note` holds the words, only while the button is enabled.
- A stopped card's recommended way out keeps "(Recommended)" in its label, and so do a question's options.
- Tests that pinned the longer label now pin the short label and the note: `laneActions.test.ts`, `size.test.ts` and
  `Card.test.tsx`.
