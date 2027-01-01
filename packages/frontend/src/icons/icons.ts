// Hive's line icons by hive's own ids (docs/specs/2026-12-01-line-icons-folded-into-the-restyle.md), and the project
// icons: two-tone, one file per id in projects/. This folder is the sets' master copy: svg/, projects/ and icons.json
// are changed here, as README.md says; LICENSE-ICONS is their MIT notice. Components draw a line icon through ui/Icon
// and a project's through ui/ProjectMark, and never import an SVG themselves (icons.test.ts).
import { PROJECT_ICONS, type Lane, type LaneActionId } from "@hive/shared";
import icons from "./icons.json";
import type { IconStyleSet } from "./iconStyle";
import projectInk from "./projectInk.json";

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
// This computer's own drawings of the project icons, by the same ids, and each one's ink edge: pika/projects/ is
// git-ignored with the rest of pika/, and the tests never read it either.
const ownProjectFiles =
  import.meta.env.MODE === "test" ? {} : import.meta.glob<string>("./pika/projects/*.svg", { query: "?raw", import: "default", eager: true });
const ownProjectInkFiles =
  import.meta.env.MODE === "test"
    ? {}
    : import.meta.glob<Record<string, number>>("./pika/projects/ink.json", { import: "default", eager: true });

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
 * What an id draws in a style: the set's drawing for the id, then for the id's file. An id this computer draws on its
 * own, apart from the ids that share its file, never takes the set's drawing of that file: Pikaicons may have the
 * file's drawing in a style and not the id's, and the id would then look like the others. It stays as it is without
 * the style.
 */
export function pickStyledMarkup(
  name: string,
  file: string,
  styled: Readonly<Record<string, string>>,
  own: ReadonlyMap<string, string>,
): string | undefined {
  return styled[name] ?? (own.has(name) ? undefined : styled[file]);
}

/**
 * One icon in the style Settings' Icon style picked: the set's drawing for the id, then for its file, as pika/ names
 * them. With no set (Standard, or a set still on its way), and for an icon the set leaves out, the icon as
 * `iconMarkup` draws it.
 */
export function styledIconMarkup(name: IconName, set: IconStyleSet | null): string {
  return (set ? pickStyledMarkup(name, iconFile(name), set.icons, ownMarkup) : undefined) ?? iconMarkup(name);
}

/** One set of project icons: each id's inner markup, and each id's ink left edge in the 16 units of its file. */
export interface ProjectIconSet {
  markup: ReadonlyMap<string, string>;
  ink: Readonly<Record<string, number>>;
}

const repoProjects: ProjectIconSet = { markup: projectMarkup, ink: projectInk };
const ownProjects: ProjectIconSet = { markup: byName(ownProjectFiles), ink: Object.values(ownProjectInkFiles)[0] ?? {} };

/**
 * What a project icon draws, and where its ink starts: always from one set, so a drawing never takes the other set's
 * edge. A computer with drawings of its own draws those first. An id it has no drawing for keeps the repo's file, so
 * two such projects still differ: the hive gives a new project the first unused id of all of `PROJECT_ICONS`. An id
 * no file has, such as one from a newer hive, shows a folder, this computer's own first.
 */
export function pickProjectIcon(icon: string, own: ProjectIconSet, repo: ProjectIconSet): { markup: string; left: number } {
  for (const [set, id] of [[own, icon], [repo, icon], [own, "folder"], [repo, "folder"]] as const) {
    const markup = set.markup.get(id);
    if (markup !== undefined) return { markup, left: set.ink[id] ?? 0 };
  }
  throw new Error("No file projects/folder.svg");
}

/**
 * One project icon, to draw inside an `<svg viewBox="0 0 16 16">`: its shape in currentColor, its details in
 * `--icon-detail`, and its ink's left edge. This computer's own drawing where pika/projects/ has any, and projects/'s
 * where it has none.
 */
export function projectIcon(icon: string): { markup: string; left: number } {
  return pickProjectIcon(icon, ownProjects, repoProjects);
}

/**
 * One project icon in the style Settings' Icon style picked, with that drawing's own ink edge. With no set, and for an
 * icon the set leaves out, the icon as `projectIcon` draws it.
 */
export function styledProjectIcon(icon: string, set: IconStyleSet | null): { markup: string; left: number } {
  return set?.projects[icon] ?? projectIcon(icon);
}

/** One project icon's inner markup: see `projectIcon`. */
export function projectIconMarkup(icon: string): string {
  return projectIcon(icon).markup;
}

/** The icons a set offers to pick: the ones it draws, in `PROJECT_ICONS`' order, and all of them when it draws none. */
export function projectChoices(own: ProjectIconSet): readonly (typeof PROJECT_ICONS)[number][] {
  return own.markup.size === 0 ? PROJECT_ICONS : PROJECT_ICONS.filter((choice) => own.markup.has(choice.id));
}

/**
 * The project icons the picker offers here: every one in `PROJECT_ICONS`, or, on a computer with drawings of its own,
 * the ones it has a drawing for.
 */
export const projectIconChoices = projectChoices(ownProjects);
