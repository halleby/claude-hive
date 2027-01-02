import { useId, useState } from "react";
import { Link } from "react-router";
import type { NextIdea, NextSuggestion, ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import type { NextState } from "./next";
import { usePhoneWidth } from "./phone";
import { Button } from "./ui/Button";
import { Panel } from "./ui/Panel";
import { PanelHead } from "./ui/PanelHead";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./NextList.module.css";

/** What a suggestion's two buttons do, and that a Decline is for good. */
const ABOUT_SUGGESTIONS = "Add makes it an idea. Decline drops it for good.";

interface Props {
  next: NextState;
  /** Every project, for each row's mark and name. */
  projects: ProjectSummary[];
  /** The Projects filter: whether a project's ideas and suggestions show. */
  isShown: (projectId: string) => boolean;
  /** The Projects filter hides at least one project: the empty lines say "in the projects shown". */
  filtered: boolean;
}

/**
 * Next's two panels on its own page (docs/specs/2026-12-12-next-on-its-own-page.md), filled by one ranking
 * (docs/changelog/2026-12-12-up-next.md, docs/changelog/2026-12-12-next-suggests-missing-work.md). **Rank:** every idea
 * of the projects shown that can start, numbered in the ranker's order, each with its project, its reason and Start.
 * **Scan:** every suggestion of the projects shown, each with where it was found, Add and Decline. Nothing folds and
 * nothing is cut short. Nothing lights: neither panel is a card's state.
 */
export function NextList({ next, projects, isShown, filtered }: Props) {
  const id = useId();
  const [started, setStarted] = useState<NextIdea | null>(null);
  const { view } = next;
  if (!view) return null;
  const ideas = view.ideas.filter((idea) => isShown(idea.projectId));
  const suggestions = view.suggestions.filter((suggestion) => isShown(suggestion.projectId));
  const byId = new Map(projects.map((project) => [project.id, project]));
  const rankId = `${id}-rank`;
  const scanId = `${id}-scan`;
  // An idea the ranker hasn't placed yet comes last and has no number, so the ranked ones count from 1 without a gap.
  let place = 0;

  return (
    <>
      <Panel aria-labelledby={rankId}>
        <PanelHead title={<span id={rankId}>Rank</span>}>
          <span className={styles.count}>
            <span className={styles.num}>{ideas.length}</span> {ideas.length === 1 ? "idea" : "ideas"}
          </span>
        </PanelHead>
        {started ? (
          <p className={styles.started} role="status">
            “{started.title}” is in Refine now. <Link to={`/cards/${started.cardId}`}>Open the card</Link>
          </p>
        ) : null}
        {ideas.length === 0 ? (
          <p className={styles.empty}>
            {filtered ? "No idea can start in the projects shown." : "No idea can start now."}
          </p>
        ) : (
          <ol className={styles.list} data-kind="ideas" aria-label="Ideas to start">
            {ideas.map((idea) => (
              <NextItem
                key={idea.cardId}
                idea={idea}
                place={idea.reason === null ? null : ++place}
                project={byId.get(idea.projectId)}
                onStarted={setStarted}
              />
            ))}
          </ol>
        )}
      </Panel>
      <Panel aria-labelledby={scanId}>
        <PanelHead title={<span id={scanId}>Scan</span>}>
          <span className={styles.count}>
            <span className={styles.num}>{suggestions.length}</span> suggested
          </span>
        </PanelHead>
        {/* What the panel holds is the page's note; what its two buttons do, and that a Decline is for good, stays here. */}
        <p className={styles.about}>{ABOUT_SUGGESTIONS}</p>
        {suggestions.length === 0 ? (
          <p className={styles.empty}>{filtered ? "Nothing to suggest in the projects shown." : "Nothing to suggest."}</p>
        ) : (
          <ul className={styles.list} data-kind="suggestions">
            {suggestions.map((suggestion) => (
              <SuggestionItem
                key={suggestion.id}
                suggestion={suggestion}
                project={byId.get(suggestion.projectId)}
                answer={next.answer}
              />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

/**
 * A project's next idea on the project's own page (docs/changelog/2027-01-02-project-page.md): Rank's row, with no place
 * and no project, since the page says the project. It stands in a narrow column, so Start is under its words.
 */
export function SideNextIdea({ idea, onStarted }: { idea: NextIdea; onStarted: (idea: NextIdea) => void }) {
  return (
    <ul className={styles.list} data-kind="ideas" data-narrow="">
      <NextItem key={idea.cardId} idea={idea} place={null} ownPage onStarted={onStarted} />
    </ul>
  );
}

/** What Next suggests for one project, on the project's own page: Scan's rows, as `SideNextIdea` draws Rank's. */
export function SideSuggestions({ suggestions, answer }: { suggestions: NextSuggestion[]; answer: NextState["answer"] }) {
  return (
    <>
      <p className={styles.about}>{ABOUT_SUGGESTIONS}</p>
      <ul className={styles.list} data-kind="suggestions" data-narrow="">
        {suggestions.map((suggestion) => (
          <SuggestionItem key={suggestion.id} suggestion={suggestion} ownPage answer={answer} />
        ))}
      </ul>
    </>
  );
}

/**
 * A row's buttons: compact on the desktop, where Start is what the page is for, and the phone's small ones as they were
 * (docs/changelog/2027-01-01-three-desktop-layouts.md: three tiers, and the phone keeps its structure).
 * On a project's own page they are as tall and as wide as the page's other buttons.
 */
function useRowButton(ownPage: boolean): { compact: true } | { size: "sm" } {
  return usePhoneWidth() && !ownPage ? { size: "sm" } : { compact: true };
}

function ProjectName({ project }: { project: ProjectSummary }) {
  return (
    <span className={styles.project}>
      <ProjectMark size="sm" color={project.color} icon={project.icon} />
      <span className={styles.projectName}>{project.name}</span>
    </span>
  );
}

/**
 * One idea: its place in the ranking, its project, its title, which opens its card, and its reason. Start moves it to
 * Refine; the row leaves with the hive's next answer, and a refusal stays on the row. The link carries no Home state,
 * as the Board's tiles don't, so a lane action on the card doesn't send you back here or to Home.
 */
function NextItem({ idea, place, project, ownPage = false, onStarted }: {
  idea: NextIdea;
  /** Null for an idea the ranker hasn't placed yet. */
  place: number | null;
  /** Left out on the project's own page; undefined too while the page's list of projects loads. */
  project?: ProjectSummary | undefined;
  ownPage?: boolean;
  onStarted: (idea: NextIdea) => void;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const look = useRowButton(ownPage);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      await api.moveCard(idea.cardId, { lane: "refine" });
      onStarted(idea);
    } catch (err) {
      setError((err as Error).message);
      setStarting(false);
    }
  }

  return (
    <li className={styles.item}>
      {place === null ? null : <span className={styles.place}>{place}</span>}
      {project ? <ProjectName project={project} /> : null}
      <Link to={`/cards/${idea.cardId}`} className={`${styles.title} ${styles.link}`}>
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
      <Button {...look} className={styles.start} disabled={starting} onClick={() => void start()}>
        {starting ? "Starting…" : "Start"}
      </Button>
    </li>
  );
}

/**
 * One suggestion: its title over its text and where the ranker found it. Add makes it an idea in its project; Decline
 * drops it for good. Either takes the row off the list; a refusal stays on the row.
 */
function SuggestionItem({ suggestion, project, ownPage = false, answer }: {
  suggestion: NextSuggestion;
  project?: ProjectSummary | undefined;
  ownPage?: boolean;
  answer: NextState["answer"];
}) {
  const [pressing, setPressing] = useState<"add" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const look = useRowButton(ownPage);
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
      {project ? <ProjectName project={project} /> : null}
      <span id={titleId} className={styles.title}>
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
        <Button {...look} aria-describedby={titleId} disabled={pressing !== null} onClick={() => void press("add")}>
          {pressing === "add" ? "Adding…" : "Add"}
        </Button>
        <Button
          {...look}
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
