import { useState } from "react";
import { Link, useLocation } from "react-router";
import type { ProjectSummary, UpNextIdea } from "@hive/shared";
import { api } from "../api/client";
import { fromHome } from "./fromForYou";
import type { UpNextState } from "./upNext";
import { clockTime, dayWords } from "./usageTime";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import { PanelHead } from "./ui/PanelHead";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./UpNextList.module.css";

/** How many ideas the list shows before Show all. */
export const UP_NEXT_SHOWN = 5;

interface Props {
  upNext: UpNextState;
  /** Every project, for each idea's mark and name. */
  projects: ProjectSummary[];
  /** The projects Home shows (the Projects filter, a folder); null shows every project's ideas. */
  shownIds: ReadonlySet<string> | null;
}

/**
 * Up next on Home (docs/changelog/2026-12-12-up-next.md): the ideas to start next, of the projects shown, in the
 * ranker's order, each with its project, its reason and Start. The head says when it was ranked, or that it ranks now,
 * with Rank again; a line under it says why the last ranking failed or waits.
 */
export function UpNextList({ upNext, projects, shownIds }: Props) {
  const [all, setAll] = useState(false);
  const { view, error, pressing } = upNext;
  if (!view) return null;
  const ideas = view.ideas.filter((idea) => !shownIds || shownIds.has(idea.projectId));
  const shown = all ? ideas : ideas.slice(0, UP_NEXT_SHOWN);
  const byId = new Map(projects.map((project) => [project.id, project]));
  // Today's ranking says its clock alone; an older one its day too, so it never reads as today's.
  const day = view.rankedAt ? dayWords(view.rankedAt, Date.now()) : "";
  const state = view.ranking ? (
    "Ranking…"
  ) : view.rankedAt ? (
    <>
      Ranked {day && day !== "today" ? `${day} ` : ""}
      <span className={styles.time}>{clockTime(view.rankedAt)}</span>
    </>
  ) : (
    "Not ranked yet"
  );

  return (
    <Panel className={styles.panel} aria-labelledby="up-next-title">
      <PanelHead title={<span id="up-next-title">Up next</span>}>
        <span className={styles.state} role="status">
          {state}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className={styles.rank}
          disabled={view.ranking || pressing}
          onClick={() => void upNext.rankAgain()}
        >
          Rank again
        </Button>
      </PanelHead>
      {view.line || error ? (
        <p className={styles.line} role="alert">
          {error ?? view.line}
        </p>
      ) : null}
      {ideas.length === 0 ? (
        <p className={styles.empty}>No idea can start now.</p>
      ) : (
        <ol className={styles.list}>
          {shown.map((idea) => (
            <UpNextItem key={idea.cardId} idea={idea} project={byId.get(idea.projectId)} />
          ))}
        </ol>
      )}
      {ideas.length > UP_NEXT_SHOWN ? (
        <Button size="sm" variant="ghost" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${ideas.length}`}
        </Button>
      ) : null}
    </Panel>
  );
}

function UpNextItem({ idea, project }: { idea: UpNextIdea; project: ProjectSummary | undefined }) {
  const location = useLocation();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      await api.moveCard(idea.cardId, { lane: "refine" });
    } catch (err) {
      setError((err as Error).message);
      setStarting(false);
    }
  }

  return (
    <li className={styles.item}>
      <span className={styles.project}>
        {project ? <ProjectMark size="sm" color={project.color} icon={project.icon} /> : null}
        <span className={styles.projectName}>{project?.name ?? ""}</span>
      </span>
      <Link
        to={`/cards/${idea.cardId}`}
        state={fromHome(location.pathname + location.search)}
        className={styles.title}
        title={idea.title}
      >
        {idea.title}
      </Link>
      <span className={styles.reason} data-ranked={idea.reason !== null}>
        {idea.reason ?? "Not ranked yet"}
      </span>
      {error ? (
        <span className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
      <Button size="sm" className={styles.start} disabled={starting} onClick={() => void start()}>
        {starting ? "Starting…" : "Start"}
      </Button>
    </li>
  );
}
