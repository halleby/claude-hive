# Every role's model has a price

A test fails when a role uses a model the Tokens pages have no price for, or when the installed Claude Code knows a newer
model of a family that has none. Without a price a card's cost leaves that model's tokens out.

## Detail

- The newest models are read from the installed Claude Code program itself, since an alias such as `opus` runs as the
  newest one it knows. An Agent SDK update that brings a new model therefore fails the test until its price is added.
