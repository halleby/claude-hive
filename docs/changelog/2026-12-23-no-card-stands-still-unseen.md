# No card stands still unseen after a start

At each start, a card that is marked as working with nothing running gets a line that says so, a Retry, and its place on
Home. Such a card used to look busy for as long as nobody opened it.

## Detail

- It's the last sweep, after every one that knows its own case, and it writes to the hive's log: a card it finds is one an
  earlier sweep missed.
- In Refine, Mockup and Spec with no message to send again, the line offers Park in words instead of Retry.
- It runs at a start only. A card that stops moving while the hive runs is caught at the next one.
