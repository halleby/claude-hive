# History keeps a picture of the mockup you said Good to

At Good in Mockup, the hive now takes a picture of the mockup's page and keeps it with the card, so a finished Mockup lane
shows what you approved, also when you didn't keep the mockup and its pages are gone. CONCEPT.md promised this; it was
never built.

## Detail

- `ChromeCamera` (`preview/mockupShot.ts`) uses the installed Chrome, or Edge, through the playwright-core that comes with
  the tester's browser. Nothing is downloaded, and no dependency is added.
- The page gets files from the mockup's folder only, through the same check as the hive's mockup route. No other address
  resolves, so a mockup that loads a font or an image from the web shows without it.
- The picture is 1280 wide, at most 4,000 high, in `<data dir>/mockup-shots/<card>/`. Delete removes the folder; Park, Drop
  and the landing keep it.
- It's taken after the move to Spec and never holds it. A picture that fails is logged, and the lane shows as before.
- A Claude Design link gets none: no session and no headless browser can open it.
- Mockups approved before this have no picture.
