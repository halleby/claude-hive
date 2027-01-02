import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BoardResponse, CardSummary, HiveEvent, ProjectChatSummary, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { applyProjectEvent } from "./projectList";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((one) => one.id === item.id);
  return index === -1 ? [...list, item] : list.with(index, item);
}

/** The board with one event applied; the same board for an event that isn't about it. */
function applyEvent(board: BoardResponse, event: HiveEvent): BoardResponse {
  switch (event.type) {
    case "project.updated":
    case "project.deleted":
    case "projects.reordered":
      return { ...board, projects: applyProjectEvent(board.projects, event) };
    case "card.updated":
      return { ...board, cards: upsert(board.cards, event.card) };
    case "card.deleted":
      return { ...board, cards: board.cards.filter((card) => card.id !== event.cardId) };
    case "projectChat.updated":
      return { ...board, chats: upsert(board.chats, event.chat) };
    case "projectChat.deleted":
      return { ...board, chats: board.chats.filter((chat) => chat.id !== event.chatId) };
    default:
      return board;
  }
}

/**
 * One project off the board, with its cards in every lane and its chats, for its own page
 * (docs/changelog/2027-01-02-project-page.md). It doesn't follow the Projects filter, so a hidden project's page works
 * too. `project` is null until the board answers, and once it has answered without it: removed, or a wrong address.
 */
export function useProjectBoard(projectId: string) {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only the newest load counts, whichever way an older one ends.
  const counter = useRef(0);
  // What arrived since the newest load was sent, null while none runs: its answer may be older, so they go over it.
  const since = useRef<HiveEvent[] | null>(null);

  const load = useCallback(async () => {
    const mine = ++counter.current;
    since.current = [];
    try {
      const read = await api.board();
      if (mine !== counter.current) return;
      setBoard((since.current ?? []).reduce(applyEvent, read));
      since.current = null;
      setError(null);
    } catch (err) {
      if (mine !== counter.current) return;
      since.current = null;
      setError(err instanceof Error ? err.message : "Could not load the project.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  // Whatever changed while the stream was down.
  useStreamOpen(() => void load());

  useHiveEvents((event) => {
    since.current?.push(event);
    setBoard((prev) => (prev ? applyEvent(prev, event) : prev));
  });

  const mine = useMemo(() => {
    const own = <T extends { projectId: string }>(list: T[] | undefined): T[] =>
      (list ?? []).filter((one) => one.projectId === projectId);
    return {
      project: (board?.projects.find((project) => project.id === projectId) ?? null) as ProjectSummary | null,
      cards: own<CardSummary>(board?.cards),
      chats: own<ProjectChatSummary>(board?.chats).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    };
  }, [board, projectId]);

  return { ...mine, loaded: board !== null, error, onBoard: setBoard };
}
