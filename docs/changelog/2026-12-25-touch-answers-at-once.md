# A press on the phone shows at once, and no hover colour stays after a tap

Every button and link dims while you press it. Before, nothing on the page had a pressed look, so on a phone a tap
showed nothing until the hive answered. A hover colour now needs a mouse, so a tapped button no longer stays lit. The
keyboard's Enter key says Send in the boxes where Enter sends.

## Detail
- Found in the design review of 2026-12-25, against the rules of the mobile-native skill (emilkowalski/skills, MIT). The
  rules were read on the web. The skill isn't installed and none of its text is in the repo.
- **The hover gate is a build step,** `packages/frontend/hoverOnlyWithMouse.ts`, a PostCSS plugin in Vite's config.
  Rejected writing the media query round 80 rules in 43 files: the next new rule would forget it, and tests read some
  of those rules as text.
- **A hover that opens something isn't gated:** a rule that sets `display`, `visibility` or `opacity`, such as the title's
  hover card or a tile's Delete. Some Android phones say they can hover, so `@media (hover: none)` alone would have left
  those out of reach there.
- **Dims, and doesn't shrink:** a scale would have needed a still form for reduced motion.
- **The Projects filter's and the colour picker's phone sheets** take `100dvh`, not `100vh`, as New idea's already did.
- **Left as they were:** pull to refresh, which reloads the page on Android, and `viewport-fit`, since without `cover` the
  browser keeps the page clear of the camera and the gesture bar itself.
- **Not verified:** a real phone. Emulation doesn't show a stuck hover.
