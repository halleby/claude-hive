// Home's project folders (docs/specs/2026-12-06-project-folders-on-home.md, Finding folders): found in the page from the
// projects' paths, never stored. A folder is a parent folder with 2 or more projects straight in it, whose own parent
// holds a project straight in it. There is no nesting: a folder deeper down is a folder of its own.
import { fillSlots } from "@hive/shared";

export interface ProjectFolder {
  /** `folder:` and the parent's path in lower case: never a project id. */
  key: string;
  /** The parent's last part, as written on disk. */
  name: string;
  /** What `?folder=` holds for it: the name, or the parent's full path when another folder has the same name. */
  address: string;
  /** Its projects, in the order they were given. */
  projectIds: string[];
}

export interface ProjectFolders {
  folders: ProjectFolder[];
  /** The folder a project sits in; a project in none isn't in the map. */
  folderOf: Map<string, ProjectFolder>;
}

interface Place {
  /** The parent folder as compared: its parts joined with `/`, in lower case. */
  parent: string;
  /** The parent folder's parent, compared the same way; null for a parent at the top of a drive or the root. */
  grandparent: string | null;
  /** The parent's last part as written. */
  name: string;
  /** The parent's path as written, without the separator after it. */
  path: string;
}

/** Where a project's folder sits; null for a path with no parent. Splits at `/` and `\`, ignoring a trailing one. */
function placeOf(path: string): Place | null {
  const trimmed = path.replace(/[\\/]+$/, "");
  const parts = trimmed.split(/[\\/]+/);
  if (parts.length < 2) return null;
  const parentParts = parts.slice(0, -1);
  const cut = trimmed.search(/[\\/]+[^\\/]*$/);
  return {
    parent: parentParts.join("/").toLowerCase(),
    grandparent: parentParts.length < 2 ? null : parentParts.slice(0, -1).join("/").toLowerCase(),
    name: parentParts[parentParts.length - 1]!,
    path: trimmed.slice(0, cut),
  };
}

/** Every folder among `projects`, whatever the Projects filter shows. */
export function projectFolders(projects: { id: string; path: string }[]): ProjectFolders {
  const places = new Map<string, Place>();
  const byParent = new Map<string, string[]>();
  for (const project of projects) {
    const place = placeOf(project.path);
    if (!place) continue;
    places.set(project.id, place);
    byParent.set(place.parent, [...(byParent.get(place.parent) ?? []), project.id]);
  }
  const folders: ProjectFolder[] = [];
  for (const [parent, ids] of byParent) {
    if (ids.length < 2) continue;
    const place = places.get(ids[0]!)!;
    if (place.grandparent === null || !byParent.has(place.grandparent)) continue;
    folders.push({ key: `folder:${parent}`, name: place.name, address: place.name, projectIds: ids });
  }
  // Two folders with the same name each open by their full path, so both rows open their own folder.
  const named = new Map<string, number>();
  for (const folder of folders) named.set(folder.name.toLowerCase(), (named.get(folder.name.toLowerCase()) ?? 0) + 1);
  for (const folder of folders) {
    if (named.get(folder.name.toLowerCase())! > 1) folder.address = places.get(folder.projectIds[0]!)!.path;
  }
  const folderOf = new Map<string, ProjectFolder>();
  for (const folder of folders) for (const id of folder.projectIds) folderOf.set(id, folder);
  return { folders, folderOf };
}

/** One thing the column's top level draws: a loose project, or a folder of projects. */
export type HomeUnit =
  | { kind: "project"; key: string; projectIds: string[]; shownIds: string[]; shows: boolean }
  | { kind: "folder"; key: string; folder: ProjectFolder; projectIds: string[]; shownIds: string[]; shows: boolean };

/**
 * Every project in order, as the column's top level draws it: a loose project is a unit, keyed by its id, and a folder
 * is one unit at its first project's place, holding all its projects in their order. A unit shows while the filter
 * shows any of its projects, and `shownIds` holds only those.
 */
export function homeUnits(
  projects: { id: string }[],
  folders: ProjectFolders,
  isShown: (id: string) => boolean,
): HomeUnit[] {
  const units: HomeUnit[] = [];
  const folderUnits = new Map<string, Extract<HomeUnit, { kind: "folder" }>>();
  for (const { id } of projects) {
    const folder = folders.folderOf.get(id);
    const shown = isShown(id);
    if (!folder) {
      units.push({ kind: "project", key: id, projectIds: [id], shownIds: shown ? [id] : [], shows: shown });
      continue;
    }
    let unit = folderUnits.get(folder.key);
    if (!unit) {
      unit = { kind: "folder", key: folder.key, folder, projectIds: [], shownIds: [], shows: false };
      folderUnits.set(folder.key, unit);
      units.push(unit);
    }
    unit.projectIds.push(id);
    if (shown) {
      unit.shownIds.push(id);
      unit.shows = true;
    }
  }
  return units;
}

/**
 * The folder units first, then the loose projects, each kind in its own order
 * (docs/specs/2026-12-14-divider-and-toggle-in-the-projects-pane.md): Home's column, the phone's By project and the
 * Projects filter draw this order, and a top-level drop saves it.
 */
export function foldersFirst<T extends HomeUnit>(units: T[]): T[] {
  return [...units.filter((unit) => unit.kind === "folder"), ...units.filter((unit) => unit.kind === "project")];
}

/**
 * A top-level drop as every project's id: the shown units, in `shownKeys`' order, fill the shown units' slots, fully
 * hidden units keep theirs, and each folder expands to all its projects, hidden ones too, side by side.
 */
export function unitOrderToProjectIds(units: HomeUnit[], shownKeys: string[]): string[] {
  const byKey = new Map(units.map((unit) => [unit.key, unit]));
  const shown = new Set(units.filter((unit) => unit.shows).map((unit) => unit.key));
  const order = fillSlots(
    units.map((unit) => unit.key),
    shownKeys.filter((key) => shown.has(key)),
  );
  return order.flatMap((key) => byKey.get(key)!.projectIds);
}

/** The folder `address` names, matched without case; null for none. */
export function folderAt<T extends HomeUnit>(units: T[], address: string | null): Extract<T, { kind: "folder" }> | null {
  if (address === null) return null;
  const wanted = address.toLowerCase();
  const found = units.find((unit) => unit.kind === "folder" && unit.folder.address.toLowerCase() === wanted);
  return (found as Extract<T, { kind: "folder" }> | undefined) ?? null;
}
