# Chat and Ideas are filled boxes in the phone's project rows

On the phone's By project, Chat and Ideas each stand in a filled 40px box, and the ideas number sits on the corner of
its box. A chat that asks turns its box the needs-you colour, with no hand beside the icon.

## Detail
- Asked for by the owner on 2026-12-26: the hand and the chat icon together were one mark too many, and the number's
  place beside the bulb was unclear. They picked this from four versions drawn on the real page. The others were no boxes
  with the number beside the bulb, outlined boxes with the number inside, and filled boxes with the number inside.
- Replaces the number's slot and the distance between the icons from `2026-12-26-phone-project-rows-even-ends`. The 16px
  at both ends stays, now measured to Ideas' box.
- **The box is drawn 40px and answers a thumb over 44px,** so the two targets fit side by side without overlapping.
- **The number is ink on the row, not a status colour:** ideas aren't urgent. It grows to its start, so the bulb never
  moves.
- **Only these rows lose the hand** (`ButtonLink`'s `hand={false}`). Chat elsewhere, and the folder's tag, keep it. The
  link's name still says "Chat, a question waits".
