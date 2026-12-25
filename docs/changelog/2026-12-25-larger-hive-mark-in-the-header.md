# The hive's mark in the header is twice as large

The comb at the top left is 23px wide on the desktop and 28px on a phone. It was 12px, since the comb fills only the
middle of its box. The header's height is the same.

## Detail
- The mark on the Pair page, the restart screen and the mockup's bar keeps its 20px box (`--logo-size`). The header has
  its own tokens, `--logo-size-header` and `--logo-size-header-phone`.
- On a phone the usage meter gives up the room: its bars shrink first, as they do in any tight row.
