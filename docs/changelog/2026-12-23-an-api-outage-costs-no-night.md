# An outage of Claude's API costs no night

A hands-off turn that Claude's API fails is now tried every 30 minutes for a day, after the first three tries in 8
minutes. Before, the card stopped after 8 minutes and waited for a Retry until you came back.

## Detail

- The chat says it once: "Still overloaded. Trying again every 30 min, for a day. Stop ends the wait." The card stays
  ▶ working and off Home, so nothing notifies you during the wait. The line in the chat shows when the next try is.
- The committer keeps to three tries: a landing holds its project's lock, and a day of tries would block every other card.
- Each try of a blind review is a new session, so a day-long outage adds up to 48 short ones.
- Edited tests in `usageLimit.test.ts`: the two that pinned the stop after 8 minutes now pin the stop after a day.
