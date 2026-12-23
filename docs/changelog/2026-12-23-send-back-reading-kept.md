# The spec keeper's reading of a Send back is kept as data

Every `feedback` event now carries `reading: { reason, points }`, on the Build and the Spec route, and `null` when you
sent the feedback on yourself after a failed read. Before, a reading that went straight to Build lived only as a chat
note, so nobody could count the bugs that got past Check. Nothing on the page changes. Ported from Martin's `4bb05c3`.

## Detail
- **A row with no `reading` key** is from before this change. Never count it as 0 bugs. Old rows are not rewritten.
- **Left out Martin's `feedbackReading` reader:** its only caller is his Stats page, which isn't in this fork.
