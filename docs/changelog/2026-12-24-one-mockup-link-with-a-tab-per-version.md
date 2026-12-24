# One mockup link, with a tab for each version

A mockup with versions has one link, "Open the mockup ↗", on the card page, on Home's entry and on a Mockup card's Board tile.
It opens a hive page at `/cards/<id>/mockup` with a tab for each version, and Pick stays by each version's name.
This reverses "each opens in its own tab" from `2026-12-16-mockup-versions-to-pick`: you compare versions in one place.

## Detail
- Revisits `2026-12-16-mockup-versions-to-pick`. Pick, Good's refusal and the deletion of the other versions are unchanged.
- Rejected a wrapper page the server builds for each card: no skins, no live update, and a second place that builds the phone's key path.
- Rejected a switcher the designer builds into each mockup: every designer turn would rebuild it, and the hive could not rely on it.
- Rejected sending every mockup through the viewer: a single page would no longer open as before, and a Claude Design link cannot be framed.
- Rejected Home's count in the bar with the tab in front, and a viewer that counts as the hive's page in front: notifications would stay quiet while you compare. `setOutOfFront` keeps them coming.
- Rejected one frame made new at each tab press: you would lose your place in a version. Each frame is kept until you reload.
- Known gap: a designer's edit to a mockup file sends no event, so no frame reloads by itself. The panel's note says to reload the tab.
- Not covered by the build: a paired phone over Meshnet, where the frame reads the keyed path `/api/m/<key>/cards/<id>/mockup/…`. The person checks it on the phone.
