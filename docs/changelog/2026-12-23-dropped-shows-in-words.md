# "Dropped" shows in words on every tile

A Dropped card's tile in Done said "Dropped" only with Settings' Pill ticked, though the docs say it always does. It now
says it under every Card state mark, and in Compact too, since a card in Done has no track to show it.

## Detail

- The badge on such a tile no longer carries `data-card-mark`, so the Card state rules in `global.css` are unchanged.
