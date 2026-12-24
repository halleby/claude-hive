# Every page can be looked at, and measured, in every skin

`npm run look` serves a hive with a card in every lane, on fake sessions and an in-memory database, at
`http://127.0.0.1:4391`. `npm run look -- --shoot` takes a picture of every page in every skin and theme at 1440 and
390 px, and lists what is hard to read or to hit. A backend test holds every page to the same measures.

Its first run found controls too small for a finger, and they are fixed: the card page's title, the lane switches in
Refine, Settings' phone switches, the spec's fold and the Tokens page's price fold are 44 px on a phone. The grip that
moves a project on Home is 24 px wide.

## Detail

- `packages/backend/src/look/`: `seed.ts` makes the board, `browser.ts` drives Chrome or Edge, `inPage.js` measures.
  It never opens your hive's database, port or repos, and `LOOK_PORT` picks another port.
- Contrast is measured on the drawn ground: 4.5:1, or 3:1 for large text. `skins.test.ts` still holds the tokens' pairs.
  Text over a picture or a gradient isn't measured.
- A control under 24 px counts only when another one is too near, as WCAG 2.2's target size has it. So a link alone on its
  line passes. On a phone a button, a switch and a fold's head must be 44 px tall. Links aren't held to 44 px.
- Left out: a Home entry's toggle, 24 px by design, and the Board tile's hidden Delete, which a touch screen never shows.
- `drawn.test.ts` skips itself where neither Chrome nor Edge is installed. It adds a few minutes to a full `npm test`.
- Not measured: hover, focus and open menus. The pictures are for you or a session to look at; no test compares them.
