// Home for one folder (docs/specs/2026-12-06-project-folders-on-home.md, Home for one folder): which folder `?folder=`
// names, the units the column's top level draws, and what needs you inside and outside it. The column, the list and
// the phone read it, so they agree. It has no side effects: ForYou replaces an address Home can't show.
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import type { CardsInProgress } from "./cardsInProgress";
import { entryProject, useForYou } from "./forYou";
import { useProjectFilter } from "./projectFilterContext";
import { folderAt, foldersFirst, homeUnits, projectFolders, type HomeUnit } from "./projectFolders";

export type FolderUnit = Extract<HomeUnit, { kind: "folder" }>;

/** What needs you among some projects: Home's entries, by card title, and the projects whose chat asks. */
export interface NeedsYou {
  cards: string[];
  chats: string[];
}

/** "Needs you: Fix the font, Add login and claufocus's chat", for the lamp's and Back to Home's titles. */
export function needsYouTitle(needs: NeedsYou): string {
  const parts = [...needs.cards, ...needs.chats.map((project) => `${project}'s chat`)];
  const words = parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Needs you: ${words}`;
}

/** The address of a folder on Home: `/` with its `folder` search parameter. */
export function folderHref(address: string): string {
  return `/?${new URLSearchParams({ folder: address }).toString()}`;
}

export interface HomeFolder {
  /** Every unit in the column's order, hidden ones too. */
  units: HomeUnit[];
  /** The units the Projects filter shows. */
  shown: HomeUnit[];
  /** The folder Home shows, or null for all of Home. */
  folder: FolderUnit | null;
  /** The folder's shown project ids, or null for all of Home. */
  shownIds: ReadonlySet<string> | null;
  /** `?folder=` names something Home can't show, once the board has loaded: a folder that's gone or all hidden. */
  unknown: boolean;
  /** What needs you among the given projects, or null for nothing. */
  needsYouIn: (projectIds: Iterable<string>) => NeedsYou | null;
  /**
   * The projects among the given ones whose chat has a reply you haven't seen, by name
   * (docs/changelog/2026-12-12-project-chat-unread-replies.md); empty for none.
   */
  repliedIn: (projectIds: Iterable<string>) => string[];
  /** Inside a folder: what needs you in the other shown projects, or null. */
  outside: NeedsYou | null;
  /** Inside a folder: how many of Home's entries are in the other shown projects. */
  outsideEntries: number;
}

export function useHomeFolder(board: CardsInProgress): HomeFolder {
  const [params] = useSearchParams();
  const address = params.get("folder");
  const { isShown } = useProjectFilter();
  const { items, entries } = useForYou();

  const folders = useMemo(() => projectFolders(board.projects), [board.projects]);
  const units = useMemo(
    () => foldersFirst(homeUnits(board.projects, folders, isShown)),
    [board.projects, folders, isShown],
  );
  const shown = useMemo(() => units.filter((unit) => unit.shows), [units]);
  const folder = useMemo(() => folderAt(shown, address), [shown, address]);
  const shownIds = useMemo(() => (folder ? new Set(folder.shownIds) : null), [folder]);
  const unknown = address !== null && board.loaded && !board.error && folder === null;

  const needsYouIn = useCallback(
    (projectIds: Iterable<string>): NeedsYou | null => {
      const ids = new Set(projectIds);
      const cards = items.filter((item) => ids.has(item.card.projectId)).map((item) => item.card.title);
      const chats = board.groups
        .filter((group) => ids.has(group.project.id) && group.chats.some((chat) => chat.state === "asking"))
        .map((group) => group.project.name);
      return cards.length + chats.length === 0 ? null : { cards, chats };
    },
    [items, board.groups],
  );

  const repliedIn = useCallback(
    (projectIds: Iterable<string>): string[] => {
      const ids = new Set(projectIds);
      return board.groups
        .filter((group) => ids.has(group.project.id) && group.chats.some((chat) => chat.unread))
        .map((group) => group.project.name);
    },
    [board.groups],
  );

  const otherIds = useMemo(
    () => (shownIds ? board.groups.map((group) => group.project.id).filter((id) => !shownIds.has(id)) : []),
    [board.groups, shownIds],
  );
  const outside = useMemo(() => (shownIds ? needsYouIn(otherIds) : null), [shownIds, needsYouIn, otherIds]);
  const outsideEntries = useMemo(() => {
    if (!shownIds) return 0;
    const other = new Set(otherIds);
    return entries.filter((entry) => other.has(entryProject(entry))).length;
  }, [shownIds, otherIds, entries]);

  return { units, shown, folder, shownIds, unknown, needsYouIn, repliedIn, outside, outsideEntries };
}
