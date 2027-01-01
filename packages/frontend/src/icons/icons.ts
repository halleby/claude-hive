// Hive's line icons by hive's own ids (docs/specs/2026-12-01-line-icons-folded-into-the-restyle.md), and the project
// icons: two-tone, one file per id in projects/. This folder is the sets' master copy: svg/, projects/ and icons.json
// are changed here, as README.md says; LICENSE-ICONS is their MIT notice. Components draw a line icon through ui/Icon
// and a project's through ui/ProjectMark, and never import an SVG themselves (icons.test.ts).
import type { Lane, LaneActionId } from "@hive/shared";
import icons from "./icons.json";

/** The seven groups of icons.json; `about` is its description, not a group. */
type Groups = Omit<typeof icons, "about">;
type Group = keyof Groups & string;

/** An icon by hive's id: `lanes.build`, `laneActions.retry`, `navigation.menu`, `badges.needs-you`. */
export type IconName = { [G in Group]: `${G}.${keyof Groups[G] & string}` }[Group];

/** Every lane has an icon: typecheck fails if icons.json misses one. */
export type LaneIcons = Record<Lane, string>;
/** Every lane action has an icon: typecheck fails if icons.json misses one. */
export type LaneActionIcons = Record<LaneActionId, string>;

export const laneIcons: LaneIcons = icons.lanes;
export const laneActionIcons: LaneActionIcons = icons.laneActions;

const files = import.meta.glob<string>("./svg/*.svg", { query: "?raw", import: "default", eager: true });
// This computer's own drawings of the line icons, by the same file names, or by an id for one id's own drawing:
// pika/ is git-ignored (README.md, "Pikaicons on your own computer"), so a fresh clone has none and draws svg/. The
// tests never read it, so they say the same with the folder and without it.
const ownFiles =
  import.meta.env.MODE === "test" ? {} : import.meta.glob<string>("./pika/*.svg", { query: "?raw", import: "default", eager: true });
const projectFiles = import.meta.glob<string>("./projects/*.svg", { query: "?raw", import: "default", eager: true });

/** A file's markup without its outer `<svg …>` and `</svg>`. The checkout may have CRLF and a trailing newline. */
export function innerMarkup(file: string): string {
  return file.replace(/^\s*<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}

/** Each file's inner markup, by its name without `.svg`. */
const byName = (folder: Record<string, string>) =>
  new Map(Object.entries(folder).map(([path, file]) => [path.replace(/^.*\//, "").replace(/\.svg$/, ""), innerMarkup(file)]));

const markup = byName(files);
const ownMarkup = byName(ownFiles);

/**
 * What an id draws: this computer's own drawing for the id, then its own drawing of the id's file, then the repo's
 * file. An id's name has a dot and a file's has none, so the two never meet in `own`.
 */
export function pickMarkup(
  name: string,
  file: string,
  own: ReadonlyMap<string, string>,
  repo: ReadonlyMap<string, string>,
): string | undefined {
  return own.get(name) ?? own.get(file) ?? repo.get(file);
}

const projectMarkup = byName(projectFiles);

/** The file an id names, such as `hammer` for `lanes.build`. */
export function iconFile(name: IconName): string {
  const dot = name.indexOf(".");
  const group = (icons as unknown as Record<string, Record<string, string>>)[name.slice(0, dot)];
  const file = group?.[name.slice(dot + 1)];
  if (file === undefined) throw new Error(`No icon named ${name}`);
  return file;
}

/**
 * One icon's inner markup, to draw inside an `<svg viewBox="0 0 24 24">`: this computer's own drawing where pika/ has
 * one for the id or for its file, and svg/'s where it doesn't.
 */
export function iconMarkup(name: IconName): string {
  const file = iconFile(name);
  const inner = pickMarkup(name, file, ownMarkup, markup);
  if (inner === undefined) throw new Error(`No file svg/${file}.svg for ${name}`);
  return inner;
}

/**
 * One project icon's inner markup, to draw inside an `<svg viewBox="0 0 16 16">`: its shape in currentColor, its details
 * in `--icon-detail`. An id this page doesn't know, such as one from a newer hive, draws a folder.
 */
export function projectIconMarkup(icon: string): string {
  return projectMarkup.get(icon) ?? projectMarkup.get("folder")!;
}
