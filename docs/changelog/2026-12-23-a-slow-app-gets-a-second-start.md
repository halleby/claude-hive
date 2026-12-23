# A slow app gets a second start

When the tester's app doesn't come up in time, the hive starts it once more before it calls that a bug. Two of the last 32
cards went back to Build only because the computer was busy.

## Detail

- Only an app that ran out of time gets it (`slowStart`). One that ended by itself is a bug at once, as before.
- All of the card's servers start again, since a page often waits for its backend.
- Try it's app gets no second start: you see it, and Start is there.
