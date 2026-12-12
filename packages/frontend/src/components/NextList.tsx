import { useId, useState } from "react";
import { Link, useLocation } from "react-router";
import type { NextIdea, NextSuggestion, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { fromHome } from "./fromForYou";
import type { NextState } from "./next";
import { useNextFolded } from "./nextFolded";
import { clockTime, dayWords } from "./usageTime";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { Panel } from "./ui/Panel";
import { PanelHead } from "./ui/PanelHead";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./NextList.module.css";

/** How many ideas, and how many suggestions, the list shows before Show all. */
export const NEXT_SHOWN = 5;

interface Props {
  next: NextState;
  /** Every project, for each row's mark and name. */
  projects: ProjectSummary[];
  /** The projects Home shows (the Projects filter, a folder); null shows every project's. */
  shownIds: ReadonlySet<string> | null;
}

/**
 * Next at the top of Home (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md):
 * the ideas to start next, of the projects shown, in the ranker's order, each with its project, its reason and Start;
 * then the work the ranker suggests adding, each with where it was found, Add and Decline. The head's title folds it
 * away, open until you fold it, and says how many of each wait while folded; the head also says when it was ranked,
 * or that it ranks now, with Rank again. A line under it says why the last ranking failed or waits.
 */
export function NextList({ next, projects, shownIds }: Props) {
  const [allIdeas, setAllIdeas] = useState(false);
  const [allSuggested, setAllSuggested] = useState(false);
  const { folded, toggle } = useNextFolded();
  const bodyId = useId();
  const { view, error, pressing } = next;
  if (!view) return null;
  const shownProject = (projectId: string) => !shownIds || shownIds.has(projectId);
  const ideas = view.ideas.filter((idea) => shownProject(idea.projectId));
  const suggestions = view.suggestions.filter((suggestion) => shownProject(suggestion.projectId));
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
    <Panel className={styles.panel} aria-labelledby="next-title" data-folded={folded ? "" : undefined}>
      <PanelHead
        className={styles.head}
        title={
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={!folded}
            aria-controls={bodyId}
            onClick={toggle}
          >
            <span className={styles.chevron} data-open={folded ? "false" : "true"}>
              <Icon name="controls.fold" />
            </span>
            <span id="next-title">Next</span>
          </button>
        }
      >
        {folded ? (
          <span className={styles.summary}>
            <span className={styles.num}>{ideas.length}</span> {ideas.length === 1 ? "idea" : "ideas"}
            {suggestions.length > 0 ? (
              <>
                {" · "}
                <span className={styles.num}>{suggestions.length}</span> suggested
              </>
            ) : null}
          </span>
        ) : null}
        <span className={styles.state} role="status">
          {state}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className={styles.rank}
          disabled={view.ranking || pressing}
          onClick={() => void next.rankAgain()}
        >
          Rank again
        </Button>
      </PanelHead>
      {/* Folded, a refused Rank again still says why: the head keeps the button, so it keeps its answer too. */}
      {folded && error ? (
        <p className={styles.line} role="alert">
          {error}
        </p>
      ) : null}
      <div id={bodyId} className={styles.body} hidden={folded}>
        {view.line || error ? (
          <p className={styles.line} role="alert">
            {error ?? view.line}
          </p>
        ) : null}
        {ideas.length === 0 ? (
          <p className={styles.empty}>No idea can start now.</p>
        ) : (
          <ol className={styles.list} aria-label="Ideas to start">
            {(allIdeas ? ideas : ideas.slice(0, NEXT_SHOWN)).map((idea) => (
              <NextItem key={idea.cardId} idea={idea} project={byId.get(idea.projectId)} />
            ))}
          </ol>
        )}
        {ideas.length > NEXT_SHOWN ? (
          <Button size="sm" variant="ghost" className={styles.more} aria-expanded={allIdeas} onClick={() => setAllIdeas(!allIdeas)}>
            {allIdeas ? "Show fewer" : `Show all ${ideas.length}`}
          </Button>
        ) : null}
        {suggestions.length > 0 ? (
          <section className={styles.suggested} aria-labelledby="next-suggested">
            <h3 id="next-suggested" className={styles.subhead}>
              Suggested from your repos
            </h3>
            <ul className={styles.list}>
              {(allSuggested ? suggestions : suggestions.slice(0, NEXT_SHOWN)).map((suggestion) => (
                <SuggestionItem
                  key={suggestion.id}
                  suggestion={suggestion}
                  project={byId.get(suggestion.projectId)}
                  answer={next.answer}
                />
              ))}
            </ul>
            {suggestions.length > NEXT_SHOWN ? (
              <Button
                size="sm"
                variant="ghost"
                className={styles.more}
                aria-expanded={allSuggested}
                onClick={() => setAllSuggested(!allSuggested)}
              >
                {allSuggested ? "Show fewer" : `Show all ${suggestions.length}`}
              </Button>
            ) : null}
          </section>
        ) : null}
      </div>
    </Panel>
  );
}

function ProjectName({ project }: { project: ProjectSummary | undefined }) {
  return (
    <span className={styles.project}>
      {project ? <ProjectMark size="sm" color={project.color} icon={project.icon} /> : null}
      <span className={styles.projectName}>{project?.name ?? ""}</span>
    </span>
  );
}

function NextItem({ idea, project }: { idea: NextIdea; project: ProjectSummary | undefined }) {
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
      <ProjectName project={project} />
      <Link
        to={`/cards/${idea.cardId}`}
        state={fromHome(location.pathname + location.search)}
        className={`${styles.title} ${styles.link}`}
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

/**
 * One suggestion: its title over its text and where the ranker found it. Add makes it an idea in its project; Decline
 * drops it for good. Either takes the row off the list; a refusal stays on the row.
 */
function SuggestionItem({ suggestion, project, answer }: {
  suggestion: NextSuggestion;
  project: ProjectSummary | undefined;
  answer: NextState["answer"];
}) {
  const [pressing, setPressing] = useState<"add" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const titleId = `next-suggestion-${suggestion.id}`;

  async function press(how: "add" | "decline") {
    setPressing(how);
    setError(null);
    try {
      await answer(suggestion.id, how);
    } catch (err) {
      setError((err as Error).message);
      setPressing(null);
    }
  }

  return (
    <li className={styles.item}>
      <ProjectName project={project} />
      <span id={titleId} className={styles.title} title={suggestion.title}>
        {suggestion.title}
      </span>
      <span className={styles.text}>{suggestion.text}</span>
      <span className={styles.source}>From {suggestion.source}</span>
      {error ? (
        <span className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
      <span className={styles.actions}>
        <Button size="sm" aria-describedby={titleId} disabled={pressing !== null} onClick={() => void press("add")}>
          {pressing === "add" ? "Adding…" : "Add"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-describedby={titleId}
          disabled={pressing !== null}
          onClick={() => void press("decline")}
        >
          Decline
        </Button>
      </span>
    </li>
  );
}
