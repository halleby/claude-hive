# Mockup versions to compare side by side

The designer can build a real choice as two or more mockup versions. Each version is a subfolder of the card's
mockup folder, `docs/mockups/<card>/<version>/`, with its own first page. The designer names them all in one
`set_mockup` call. The Mockup panel and the Home entry list each version with its own Open link and a Pick button.
Pick asks first, then deletes the other versions' folders and makes the picked one the current mockup. No version
gets a worktree, a branch or a port: the hive already serves the whole card folder. The violet Versions state goes,
since a card with versions to pick is an ordinary Needs you. The docs drop the old plan of one worktree per version.

## Outcome

**What you get:**

- A designer that, for a real choice, builds two or more versions and names them in one `set_mockup` call.
- In Mockup, the card page's Mockup panel and the Home entry list each version by name, with "Open ↗" in its own tab
  and a Pick button. Pick asks first. Then the other versions' folders are gone, and the picked one is the mockup.
- Keep and Don't keep are greyed with "Pick a version first." while versions wait for a pick. The spec writer is
  told which version you picked.
- While versions wait, Home and the notification say "2 versions ready. Pick one, or reply to the designer.", and
  the lane bar says "2 versions ready".
- No violet anywhere: a card with versions to pick shows Needs you. The docs say how versions really work.

**How to verify:**

- On a card in Mockup, ask the designer for two versions. The panel lists both names. Each "Open ↗" opens its own
  tab, at `/api/cards/<id>/mockup/<version>/…`. Home's entry for the card lists the same two, and its line says
  "2 versions ready. Pick one, or reply to the designer." The lane bar says "2 versions ready".
- Press Good · keep: it is greyed, and the line under the bar says "Pick a version first."
- Press Pick on version B and confirm. A's folder is gone from the worktree, the panel opens B's page, and the chat
  says "You picked “B · …”." Good · keep is enabled. After Good, ask the spec writer which version you picked: it
  names B.
- Send the designer a message after the pick. Its reply works on B's folder only, and doesn't mention A as present.
- The card's tile, Home entry and coupon stub show Needs you in amber while versions wait.
  `grep -rnE 'color-versions|badges\.versions|data-(state|tone)="versions"|git-compare' packages/frontend/src` finds
  nothing.

## The result

- **What:** The app: mockup versions and Pick a version, with the docs to match.
- **Goes to:** The app.
- **Steps outside the repo:** none.

## Key decisions

- **A version is a subfolder of the card's mockup folder** (diverges). The docs gave each version its own worktree
  and branch. Mockups became plain HTML pages that the hive serves on 2026-11-28, so a subfolder is enough: the
  mockup route already serves the whole card folder, and Keep already commits it. This settles both questions in
  `docs/CLAUDE_TODO.md`: the pick never has to reach the branch, and no version needs a port.
- **`set_mockup` takes `versions`, a third kind of mockup** (extends). `MockupRef` gains
  `{ kind: "versions"; versions: MockupVersion[] }` beside `pages` and `link`. Exactly one of `page`, `link` and
  `versions` is set. A new union member makes typecheck point at every reader of `MockupRef`, so none is missed.
- **Pick is a button by each version, not a lane action** (diverges). `CONCEPT.md` lists Pick a version among
  Mockup's lane actions, but a lane action takes no argument, and Pick needs the version. It stays with what it acts
  on, as Keep it after all and Save do. `LANE_ACTIONS.mockup` stays as it is. The reason words come from one shared
  function, so the panel, Home and the server say the same thing.
- **A new route, `POST /api/cards/:id/versions/:v/pick`** (new). `:v` is the version's subfolder name, so a stale
  page can't pick the wrong version by position. Pick deletes the other subfolders with `rmSync`, makes the picked
  page `current`, and records `picked` on the card's mockup. It starts no turn, like Keep it after all.
- **The designer hears of the pick on its next message** (new). Pick runs with no designer turn, so nothing tells
  the session. The next message you send in Mockup reaches the designer with one line before it that names the
  picked version. Starting a designer turn at the pick would cost tokens and make the card working for nothing.
- **A ready line of its own for versions** (extends). While `current.kind` is `versions`, a `ready` designer turn
  reads "2 versions ready. Pick one, or reply to the designer." on Home and in the notification, and "2 versions
  ready" on the lane bar. With the Versions state gone, this line says that a pick is wanted.
- **The Versions state leaves the page** (breaking). `BadgeTone` loses `versions`. Its tokens, its `[data-state]`
  block, its badge rule, its `badges.versions` icon and `svg/git-compare.svg` go. `CardState` never had it, so no
  stored data changes. Two test files lose their `versions` cases: `ui/Badge.test.tsx` (lines 7, 51, 97) and
  `styles/tokens.test.ts` (lines 116, 145). Your sign-off is the yes for these test edits. Two more tests change
  with your yes in Build: `icons/icons.test.ts` counts 56 icon files, not 57, and `backend/src/roles.test.ts` lists
  `set_mockup`'s fields as `page`, `link` and `versions`.
- **The primitive `--st-paused` stays** (reuses). Only `--color-versions` reads it now. It keeps the Instrument's
  name, which upstream CSS may still read, and every skin sets it. Removing it would touch eight skin blocks and
  `skins.test.ts` for no gain.

## Goals

- Build the versions that `CONCEPT.md` promises, with the least new machinery.
- Make the docs say how versions really work, and close the `CLAUDE_TODO.md` item.

## Non-goals

- A worktree, branch or port per version.
- Frames side by side on the card page.
- Pinned comments on a version, and the screenshot of the picked version in History.
- Versions of a Claude Design link. A link mockup stays one mockup.
- A cap on the number of versions (see Open questions).

## Design

### What the card stores

`packages/shared/src/index.ts`:

```ts
export interface MockupVersion {
  /** The designer's name for it, shown on the page: "A · Slider in the print dialog". */
  name: string;
  /** Its subfolder's name in the card's folder, and the pick route's :v: "a-slider". */
  folder: string;
  /** Its first page, relative to the worktree: "docs/mockups/<card>/a-slider/index.html". */
  page: string;
}
export type MockupRef =
  | { kind: "pages"; page: string }
  | { kind: "link"; url: string }
  | { kind: "versions"; versions: MockupVersion[] };
```

`MockupInfo` and the backend's `MockupState` (`packages/backend/src/db/index.ts`) gain
`picked?: { name: string; others: string[]; told: boolean } | null`. Missing reads as null. The card's `mockup`
column is JSON text, so no migration is needed.

### `set_mockup` with versions

`HIVE_TOOLS.set_mockup` (`sessions/hiveTools.ts`) gains `versions`, an optional array of `{ name, page }`. Its
description says: set exactly one of `page`, `link` and `versions`; two or more versions, each in its own subfolder.
`setMockup` in `hive.ts` checks, and answers "Not saved: …" in text as it does now:

- At least two versions.
- Each `name` is 1–60 characters after trimming, and no two are the same.
- Each `page` passes today's page checks: an existing `.html` file whose real path is inside the card's folder.
- Each page sits one or more levels inside a direct subfolder of the card's folder. That subfolder's name matches
  `^[a-z0-9][a-z0-9-]*$`, so it is safe in the pick route's path.
- No two versions share a subfolder.

A valid call stores `{ kind: "versions", versions }`, sets `picked` to null and emits `mockup.updated`. It answers
"The Mockup panel now lists 2 versions: A · …, B · …. The person picks one." A later call with `page` or `link`
replaces the versions as any call replaces the mockup. The role file tells the designer to remove the folders that
are no longer part of it.

### Pick

`POST /api/cards/:id/versions/:v/pick` calls `hive.pickVersion(cardId, v)`. The checks come in this order, each a
409 in the page's words:

1. The card is paused or waits for Claude's API: the existing `refuseWhilePaused` and `refuseWhileWaiting` words.
2. The card isn't in Mockup: "Pick a version works while the card is in Mockup."
3. A question waits: "Answer the designer first." A turn runs: "Wait for the designer to finish."
4. `current` isn't versions, or none has the folder `v`: "There's no version “v” to pick."

Then, inside `oneMoveAtATime`, it checks again and:

1. Deletes each other version's subfolder with `rmSync(..., { recursive: true, force: true })`. A failure refuses
   with "The other versions couldn't be deleted: <error>.", and `current` stays as it was. Pick again retries.
2. Stores `current: { kind: "pages", page: picked.page }` and
   `picked: { name, others: [the other names], told: false }`.
3. Emits `mockup.updated`, and adds a note to the Mockup chat: "You picked “B · …”. The other versions are deleted:
   “A · …”."

The picked page stays in its subfolder. Files the versions share, such as a stylesheet in the card's folder, stay
too. So Keep commits the card's folder as it does now, and the tester compares every page that is left.

### The designer's next message

In `sendMessage`, when the card is in Mockup and `mockup.picked` has `told: false`, the text that reaches the
designer starts with one line: "The person picked “B · …” with Pick a version. The hive deleted the other versions'
folders. Work on in docs/mockups/<card>/b-field/." Then `told` turns true. The chat shows only your own words.

### Keep and Don't keep wait for the pick

`packages/shared/src/laneActions.ts` exports `PICK_FIRST = "Pick a version first."`. `keepReason` and the
`dont-keep` rule return it after `busyReason`, while `input.mockup?.current?.kind === "versions"`. `leaveMockup` in
`hive.ts` refuses with the same words. Keep it after all can't meet versions, since the card leaves Mockup only after
a pick.

The file also exports `pickVersionReason(input)`: `busyReason(input, "designer")`, or null. The panel and Home grey
Pick with it. A paused or waiting card shows no Pick button, as its lane bar shows no Good.

### The ready line while versions wait

A `ready` designer turn names the versions while `current.kind` is `versions`, with N the number of versions:

- `talkLine` in `packages/backend/src/board/forYou.ts` reads the card's mockup. It returns "N versions ready. Pick
  one, or reply to the designer." in place of `READY_TEXT.mockup`. The notification says Home's words, so it changes
  with it.
- `turnStatusLine` in `packages/shared/src/laneActions.ts` takes an optional version count. With one, Mockup's
  `ready` reads "N versions ready" in place of "Mockup ready". `LaneBar.tsx` passes the count from `detail.mockup`.

After the pick, `current` is `pages`, and both lines read as they do today. A `waiting` turn keeps its own words.

### The page

`components/mockupLink.ts` gains `versionLinks(cardId, mockup)`, which returns `{ name, folder, href }` for each
version, built with `mockupPageHref`. It works on a paired phone too, as today's link does. `openMockupHref`
returns null for versions.

`MockupPanel` (versions kind) draws a list. Each row has the version's name, an "Open ↗" link and a compact plain
Pick button. The link's `target` is `mockup-<cardId>-<folder>`, so a second click reloads that version's tab and
opens no new one. Pick opens a `ConfirmRow` in its row: "Pick “B · …”? The hive deletes the other versions: “A · …”."
with Pick and Cancel. The row presses `api.pickVersion(id, folder)` (`api/client.ts`) and shows the error line on a
refusal. After the pick, the `pages` view gains one line: "You picked “B · …” of 2 versions."

Home's `MockupLine` in `ForYouEntry.tsx` draws the same list, with the same component. `MockupLookBack` shows the
picked line for a card past Mockup.

No button in the list is primary. While versions wait, the lane bar's main button, Good · keep, is greyed and keeps
only its outline. So the lit stub on the coupon track is the one lit thing.

### The designer's role

`roles/designer.md` replaces its last line with a short section on versions:

- Build versions only for a real choice, two or more, each in its own subfolder named in lowercase letters, digits
  and hyphens, with its own first page. Shared CSS can sit in the card's folder.
- Name them all in one `set_mockup` call with `versions`, each with a short name such as "A · Slider in the print
  dialog". No worktree, server or port per version.
- End that turn `ready`: the person picks with Pick a version, not by a reply.
- After a pick, your next message names the picked version. The other folders are gone: work on in the picked one.

### The spec writer

`mockupParagraph` adds one sentence when `picked` is set: "The designer built 2 versions, and the person picked
“B · …”, at <page>. The hive deleted the others: “A · …”."

### The Versions state leaves

- `components/ui/Badge.tsx`: `versions` leaves `BadgeTone` and the icon map.
- `components/ui/Badge.module.css`: the `[data-tone="versions"]` rule goes.
- `components/cardBadge.ts`: `versions` leaves `STATE_ICON`.
- `styles/global.css`: the `[data-state="versions"]` block goes.
- `styles/tokens.css`: `--color-versions`, `--color-versions-bg` and `--color-versions-text` go, and the comments
  stop naming versions.
- `icons/icons.json`: `badges.versions` goes, and so does `icons/svg/git-compare.svg`, since `icons.test.ts` needs
  every file named.
- The tests named in Key decisions lose their `versions` cases.

### The docs

- **`docs/CONCEPT.md`:** the Mockup row says versions are compared each in its own tab, with Pick by each version.
  The Lane Actions row for Mockup becomes "Good, Retry, Stop, Pause, Resume", as the code has it. Pick a version joins
  the bullet on controls that aren't lane actions. The Worktrees bullet on mockup versions becomes: versions are
  subfolders of the card's folder, and Pick deletes the others. The card list keeps "the mockup versions". A Card's
  Journey, step 3, has you pick a version before you say Good.
- **`docs/concept/feasibility-notes.md`:** line 9 drops its last sentence, "The designer builds mockup versions this
  way."
- **`PRODUCT.md`:** a card in progress is Working, Needs you, Stopped or Paused.
- **`docs/concept/the-page.md`:** "Two branches: Versions to compare" goes from the state list. The Mockup entry on
  Home lists each version with Open and Pick.
- **`docs/DESIGN-PRINCIPLES.md` and `DESIGN.md`:** colour means status with three colours: green, amber and red.
  Versions leaves the `[data-state]` list, the icon list, the Paused rule, and line 27's "working, versions and done
  only ever take their tint". Pick a version joins "Not lane actions".
- **`docs/architecture/`:** `git.md`'s Mockup versions row, `sessions.md`'s designer sentence, `api.md`'s pick route
  (`:v`, the version's folder), `data-model.md` (the Version table goes; Card's `mockup` gains versions and `picked`),
  `card-moves.md` (a Mockup row for Pick: stays in Mockup), and `project-structure.md`'s "version compare".
- **`docs/CLAUDE_TODO.md`:** the item "Picking a mockup version is undefined" goes.
- **`docs/changelog/2026-12-16-mockup-versions-to-pick.md`:** the change's entry.

## Open questions

- **Q:** Cap the number of versions at four? **Default:** no cap. The role says versions only for a real choice, and
  the list stays short in practice.
- **Q:** Should `CONCEPT.md`'s History line keep "the one you picked, kept as its screenshot"? **Default:** keep it.
  The screenshot is out of scope here, and CONCEPT runs ahead of the code.
- **Q:** Should Pick also be offered while the designer works, so you can pick mid-turn? **Default:** no. Pick
  deletes folders the designer may be writing in, so it waits as Keep does.

## Alternatives considered

- **A worktree and a port per version,** as the docs planned. It needs a branch per version, a merge of the pick
  and a running app per version. A served folder needs none of it.
- **Pick as a lane action with a version picker in the lane bar.** The bar takes no argument today, and a picker in
  it adds a pattern for one lane. A button by each link is plainer.
- **Move the picked version up to the card's folder.** Its links to shared files (`../style.css`) would break.
  Leaving it where it is costs nothing.
- **Take `versions` out of the docs instead.** The brief chose to build it, and the build is small.

## Implementation strategy

*Not part of the design — a starting point for whoever builds this.*

- **Multi-agent: the lead plus 3 chunks.** The lead builds the shared types (`MockupVersion`, the `versions` kind,
  `picked`, `PICK_FIRST`, `pickVersionReason`, the version count in `turnStatusLine`) and the backend: `setMockup`,
  `pickVersion` and its route, the `leaveMockup` refusal, the designer's prefix line, `mockupParagraph`, the versions
  ready line in `board/forYou.ts`, `roles/designer.md` and their tests.
- **In parallel from the start:** one subagent removes the Versions state from `components/ui/Badge*`,
  `cardBadge.ts`, `global.css`, `tokens.css`, `icons.json` and `git-compare.svg`, with the named test edits.
- **Once the shared types are settled:** one subagent builds the version list, Pick's `ConfirmRow`, `versionLinks`
  and `api.pickVersion` in `MockupPanel.tsx`, `mockupLink.ts`, `ForYouEntry.tsx` and `api/client.ts`. Another
  rewrites the docs listed in Design and writes the changelog entry.
- **Opus 5.5 lead, Haiku 5.5 for the Versions sweep, Sonnet 5.5 for the page and the docs.** The sweep is a
  mechanical removal. The page and the docs need judgment, but no design calls.

## Amendments

- 2026-12-18: Key decisions names two more test edits, in `icons/icons.test.ts` and `roles.test.ts`. The removed icon and the new `versions` field break them, and the person said yes in Build.
