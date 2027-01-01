# Icon style in Settings: every icon in one of Pikaicons' five styles

Settings' Look panel has an **Icon style** on a computer that has Pikaicons' styles: Standard, or every icon in
Stroke, Solid, Duo stroke, Duo solid or Contrast, kept in each browser. Standard is the page as it was: the line icons
in stroke and the project marks filled in two tones. A fresh clone has no styles and shows no choice.

## Detail
- The person asked for one selector for all the icons, if Pikaicons has styles. It has five. One choice changes the
  line icons and the project marks together; Standard is a sixth value and not one of the five, since today's page
  mixes two of them. Rejected: two choices, one for the line icons and one for the marks.
- `scripts/pika-icons.mjs` writes `pika/styles/<style>.json`, git-ignored with the rest of `pika/`: each line icon by
  the name `pika/` gives it, and each project icon sized, placed and with its ink edge, as `pika/projects/` has it.
  `--fetch` now fetches every pick in every style, about 850 files once, under the licence's daily limit of about
  3,000.
- Pikaicons hasn't drawn every icon in every style: of the 63 line drawings, 46 have solid, 58 duo stroke, 41 duo
  solid and 47 contrast, and the chevrons, the menu, the plus and the cross are stroke only. Such an icon stays as
  Standard draws it, so a style can show a few stroke icons among its own. `pika/source/no-such-style.json` keeps
  what Pikaicons' CLI said it has none of.
- An id with a drawing of its own (`navigation.next`, under `ids` in `pika.json`) never takes a style's drawing of
  the file it shares: Pikaicons has Next's drawing in stroke and duo stroke only, and in the other three Next would
  have looked like Plan. It stays as Standard draws it there (`pickStyledMarkup`).
- A line icon's second tone is Pikaicons' own opacity of the text's colour. A project mark's is `--icon-detail`. In
  the duo styles the layer with more ink is the shape (`project-icons-from-a-local-folder`). In contrast the outline
  is the shape, whichever layer has more ink: it carries the drawing, and the pale fill inside it is the detail. In
  stroke and solid a mark has one tone, which the two-tone rule for the files of `projects/` doesn't cover; only
  this computer's own files do that.
- Beehive and the hive's own icon are the same in every style: the person said the hive's icon stays.
- The page fetches a style's file when the style is first picked, as a chunk of its own (`icons/iconStyle.ts`), so
  the five sets, about 790 kB together, cost nothing on a page that never picks one. Until the file is here the page
  draws Standard, so a reload in another style shows Standard's icons for a moment. Rejected: bundling all five.
- `ui/Icon` and `ui/ProjectMark` read the style through one store (`useSyncExternalStore`), and a change in another
  tab of the same browser follows through the `storage` event. A kept style whose set is gone reads as Standard.
- The tests never read `pika/styles/` (`import.meta.env.MODE === "test"`), so they see no choice and Standard's
  drawings on every computer. The store and the two lookups are tested with made-up sets.
- One id is new: `navigation.computer`, for the rail's Computer row, which borrowed `navigation.usage`. It shares the
  gauge's file, so a fresh clone draws what it drew, and `pika.json`'s `ids` gives it Pikaicons' `monitor-01`. No file
  is new in `svg/`.
- Checked in a browser on a scratch hive: Settings, Home and a card page in each of the five styles at 1440px, and
  Settings and Home in Contrast at 390px. Not checked: every icon in every style one by one.
