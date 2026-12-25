import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { LANES, type BoardResponse, type CardSummary, type ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { BinnedLine } from "../components/BinnedLine";
import { BoardProject } from "../components/BoardProject";
import { boardSummary } from "../components/cardBadge";
import { useForYou } from "../components/forYou";
import { Header } from "../components/Header";
import { useProjectFilter } from "../components/projectFilterContext";
import { applyProjectEvent } from "../components/projectList";
import styles from "./Board.module.css";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((x) => x.id === item.id);
  if (index === -1) return [...list, item];
  const next = list.slice();
  next[index] = item;
  return next;
}

/**
 * The Board: every project and how far its cards are, at a glance (docs/changelog/2026-12-25-board-as-an-overview.md).
 * One line per card, under the lanes' names. Nothing here acts on a card: a line opens it, and Home is where you act.
 */
export function Board() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [cards, setCards] = useState<CardSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { isShown } = useProjectFilter();
  const { entries } = useForYou();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const since = useMemo(
    () => new Map(entries.flatMap((entry) => (entry.kind === "card" ? [[entry.item.card.id, entry.item.since] as const] : []))),
    [entries],
  );

  const applyBoard = useCallback((board: BoardResponse) => {
    setProjects(board.projects);
    setCards(board.cards);
  }, []);

  // Only the newest load counts, whichever way an older one ends.
  const counter = useRef(0);
  const load = useCallback(async () => {
    const mine = ++counter.current;
    try {
      const board = await api.board();
      if (mine !== counter.current) return;
      applyBoard(board);
      setLoadError(null);
    } catch (err) {
      if (mine !== counter.current) return;
      setLoadError(err instanceof Error ? err.message : "Could not load the board.");
    } finally {
      setLoaded(true);
    }
  }, [applyBoard]);

  useEffect(() => {
    void load();
  }, [load]);

  useHiveEvents((event) => {
    if (event.type === "project.updated" || event.type === "projects.reordered") {
      setProjects((prev) => applyProjectEvent(prev, event));
    } else if (event.type === "project.deleted") {
      setProjects((prev) => applyProjectEvent(prev, event));
      setCards((prev) => prev.filter((card) => card.projectId !== event.projectId));
    } else if (event.type === "card.updated") setCards((prev) => upsert(prev, event.card));
    else if (event.type === "card.deleted") setCards((prev) => prev.filter((card) => card.id !== event.cardId));
  });

  // Refetch whatever changed while the stream was down.
  useStreamOpen(() => void load());

  // The Projects filter narrows the panels and the summary's counts; Board's own data stays whole.
  const shownProjects = projects.filter((project) => isShown(project.id));
  const summary = boardSummary(
    projects.length,
    shownProjects.length,
    cards.filter((card) => isShown(card.projectId)),
    cards.filter((card) => !isShown(card.projectId)),
  );

  return (
    <div className={styles.page}>
      <Header />
      <main className={styles.main}>
        <div className={styles.head}>
          <h1 className={styles.title}>Board</h1>
          {projects.length > 0 ? <p className={styles.summary}>{summary}</p> : null}
        </div>
        <BinnedLine />
        {loadError ? (
          <p className={styles.error} role="alert">
            {loadError}
          </p>
        ) : null}
        {shownProjects.length > 0 ? (
          <div className={styles.board}>
            {/* The lanes over the tracks, for the eye: each line's own name says its lane */}
            <div className={styles.lanes} aria-hidden="true">
              <ol className={styles.laneNames}>
                {LANES.map((lane) => (
                  <li key={lane.id}>{lane.name}</li>
                ))}
              </ol>
            </div>
            {shownProjects.map((project) => (
              <BoardProject
                key={project.id}
                project={project}
                cards={cards.filter((card) => card.projectId === project.id)}
                since={since}
                nowMs={nowMs}
                onBoard={applyBoard}
              />
            ))}
          </div>
        ) : null}
        {loaded && projects.length === 0 && !loadError ? (
          <p className={styles.empty}>
            No projects yet. Add a git repository by its path on the <Link to="/projects">Projects</Link> page.
          </p>
        ) : null}
      </main>
    </div>
  );
}
