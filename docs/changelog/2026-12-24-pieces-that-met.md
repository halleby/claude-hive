# Sixteen faults where the new pieces met

Two fresh reviews read how the accepted ideas work together, and found 16 faults, none severe. Words and images you
write are kept in their own box over a restart, a message behind a waiting command stays a message, and the bin and a
Land by itself landing keep their promises after an upgrade. Each fix has a test.

## Detail

On the server:

- **Words behind a waiting command.** A command that hit the plan's limit is run again later. Words you sent meanwhile
  were joined to it, and became its arguments. They now go in `afterRetry`, on the session and the chat, and run as a
  turn of their own after the retry. A lane change, Review or a new turn clears or takes the list. It's stored, so a
  stop of the hive keeps it.
- **The bin.** Restore works out which ideas came along with the binned ones counted, and `dropWaitsOn` reaches ideas in
  the bin. A retry that comes due for a card in the bin keeps its mark, so a restored card runs it.
- **An upgrade in the middle of a landing.** `land_pressed` starts as 1 for a card in Ship that already waits in the
  queue or for the limit: a press put it there before the column existed.

On the page:

- **Two boxes without a label of their own swapped words.** `TextBox` numbers such boxes in the order they mount, and a
  reload mounted a project chat's reply and its idea form in the other order. A `TextBox` on a page with more than one
  gets a `keep` of its own.
- **Images over a reload.** The idea form, each phase, an idea's Edit and Narrow the scope keep theirs. An own-words
  answer's images are still lost.
- **The box's lists** (`@`, `/` and the card list) pick on the left button only, and a press on the key line leaves them open.
- **A pick while a press runs** is greyed with "Your last press is still on its way.", as the buttons are. On Home it
  was sent twice, and on the card page it was swallowed.
- **The focus stays with you.** The bin's questions take it, and give it back to their button, or to the page's title once
  the card is gone. Cancel in a confirm row opened from the `/` list puts it back in the box. An image's ✕ hands it to the
  next ✕, or to the box, but not on touch, where that opens the keyboard.
- **Send back** clears only what it sent. Words you typed while it was on its way were lost.
- **"… is in the bin"** also checks the bin when the event stream opens again.
