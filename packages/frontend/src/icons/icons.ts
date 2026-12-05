// Hive's line icons by hive's own ids (docs/specs/2026-12-01-line-icons-folded-into-the-restyle.md). This folder is the
// set's master copy: svg/ and icons.json are changed here, as README.md says; LICENSE-ICONS is the set's MIT notice.
// Components draw an icon through ui/Icon and never import an SVG themselves (icons.test.ts).
import type { Lane, LaneActionId, ProjectIcon } from "@hive/shared";
import icons from "./icons.json";

/** The eight groups of icons.json; `about` is its description, not a group. */
type Groups = Omit<typeof icons, "about">;
type Group = keyof Groups & string;

/** An icon by hive's id: `lanes.build`, `laneActions.retry`, `navigation.menu`, `badges.needs-you`. */
export type IconName = { [G in Group]: `${G}.${keyof Groups[G] & string}` }[Group];

/** Every lane has an icon: typecheck fails if icons.json misses one. */
export type LaneIcons = Record<Lane, string>;
/** Every lane action has an icon: typecheck fails if icons.json misses one. */
export type LaneActionIcons = Record<LaneActionId, string>;
/** Every project icon has a file: typecheck fails if icons.json misses one. */
export type ProjectIcons = Record<ProjectIcon, string>;

export const laneIcons: LaneIcons = icons.lanes;
export const laneActionIcons: LaneActionIcons = icons.laneActions;
export const projectIcons: ProjectIcons = icons.projects;

const files = import.meta.glob<string>("./svg/*.svg", { query: "?raw", import: "default", eager: true });

/** A file's markup without its outer `<svg …>` and `</svg>`. The checkout may have CRLF and a trailing newline. */
export function innerMarkup(file: string): string {
  return file.replace(/^\s*<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}

/** Each file's inner markup, by its name without `.svg`. */
const markup = new Map(
  Object.entries(files).map(([path, file]) => [path.replace(/^\.\/svg\//, "").replace(/\.svg$/, ""), innerMarkup(file)]),
);

/** The file an id names, such as `hammer` for `lanes.build`. */
export function iconFile(name: IconName): string {
  const dot = name.indexOf(".");
  const group = (icons as unknown as Record<string, Record<string, string>>)[name.slice(0, dot)];
  const file = group?.[name.slice(dot + 1)];
  if (file === undefined) throw new Error(`No icon named ${name}`);
  return file;
}

/** One icon's inner markup, to draw inside an `<svg viewBox="0 0 24 24">`. */
export function iconMarkup(name: IconName): string {
  const file = iconFile(name);
  const inner = markup.get(file);
  if (inner === undefined) throw new Error(`No file svg/${file}.svg for ${name}`);
  return inner;
}
