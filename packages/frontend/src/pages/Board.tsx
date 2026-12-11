import { useCallback, useEffect, useState, type DragEvent } from "react";
import { useNavigate } from "react-router";
import {
  LANES,
  type BoardResponse,
  type CardSummary,
  type Lane,
  type ProjectChatSummary,
  type ProjectSummary,
} from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { boardSummary } from "../components/cardBadge";
import { Header } from "../components/Header";
import { LaneSections } from "../components/LaneSections";
import { usePhoneWidth } from "../components/phone";
import { ProjectPanel } from "../components/ProjectPanel";
import { panelColumns, usePanelsFit } from "../components/panelColumns";
import { ProjectPathInput } from "../components/ProjectPathInput";
import { ProjectRow } from "../components/ProjectRow";
import { useProjectFilter } from "../components/projectFilterContext";
import { LEGACY_COMPACT_KEY, useDensity } from "../components/theme";
import { Button } from "../components/ui/Button";
import { applyProjectEvent } from "../components/projectList";
import { Icon } from "../components/ui/Icon";
import { Segmented } from "../components/ui/Segmented";
import { Switch } from "../components/ui/Switch";
import styles from "./Board.module.css";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((x) => x.id === item.id);
  if (index === -1) return [...list, item];
  const next = list.slice();
  next[index] = item;
  return next;
}

function looksLike<T extends { id: string }>(value: unknown): value is T {
  return typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";
}

type Layout = "lane" | "project";

/** Where this browser remembers the layout: a view preference for the one person at it. */
export const LAYOUT_KEY = "hive.boardLayout";

// Storage can be missing or refuse (a private window, blocked site data): then the board opens By lane, and the
// switch still works for the visit.
function readLayout(): Layout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "project" ? "project" : "lane";
  } catch {
    return "lane";
  }
}

function storeLayout(layout: Layout) {
  try {
    localStorage.setItem(LAYOUT_KEY, layout);
  } catch {
    // Remembered for this visit only.
  }
}

/**
 * Where this browser kept the Board's own Compact switch. Compact is now Settings' app-wide Density, which the switch
 * sets too; theme.tsx reads this key while no density is stored, and keeps it in step.
 */
export const COMPACT_KEY = LEGACY_COMPACT_KEY;

type BandTone = "you" | "you-plain" | "hands-off";

/**
 * The bands over By lane's headers, saying which lanes are yours and which run hands off. They're the board's wording,
 * not lane data: `withYou` can't tell Ideas' "you" from Refine to Spec's "with you". Together they cover every lane,
 * in order (checked in Board.test.tsx).
 */
export const PHASE_BANDS: { label: string; lanes: Lane[]; tone?: BandTone }[] = [
  { label: "you", lanes: ["ideas"], tone: "you-plain" },
  { label: "with you", lanes: ["refine", "mockup", "spec"], tone: "you" },
  { label: "hands off", lanes: ["plan", "build", "check"], tone: "hands-off" },
  { label: "you", lanes: ["tryit"], tone: "you" },
  { label: "hands off", lanes: ["ship"], tone: "hands-off" },
  { label: "", lanes: ["done"] },
];

export function Board() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [cards, setCards] = useState<CardSummary[]>([]);
  const [chats, setChats] = useState<ProjectChatSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<CardSummary | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [projectError, setProjectError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [layout, setLayout] = useState<Layout>(readLayout);
  // Compact is Settings' Density: the Board's switch is a second way to set it.
  const { density, setDensity } = useDensity();
  const compact = density === "compact";
  const { isShown } = useProjectFilter();
  // A phone has no room for ten columns: By lane stacks the lanes there instead.
  const phone = usePhoneWidth();
  // Called whatever the layout, as hooks must be; it observes only while By project's panels are mounted.
  const [panelsRef, fit] = usePanelsFit();

  const applyBoard = useCallback((board: BoardResponse) => {
    setProjects(board.projects);
    setCards(board.cards);
    setChats(board.chats);
  }, []);

  const load = useCallback(async () => {
    try {
      applyBoard(await api.board());
      setLoadError(null);
    } catch (err) {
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
    else if (event.type === "projectChat.updated") setChats((prev) => upsert(prev, event.chat));
    else if (event.type === "projectChat.deleted") setChats((prev) => prev.filter((chat) => chat.id !== event.chatId));
  });

  // Refetch whatever changed while the stream was down.
  useStreamOpen(() => void load());

  function chooseLayout(next: Layout) {
    setLayout(next);
    storeLayout(next);
  }

  function toggleCompact() {
    setDensity(compact ? "comfortable" : "compact");
  }

  async function addProject(create = false) {
    const value = path.trim();
    if (!value) return;
    setProjectError(null);
    if (create) setCreating(true);
    try {
      const answer = await api.addProject({ path: value, create });
      if ("missing" in answer) {
        setMissing(answer.missing);
      } else {
        applyBoard(answer);
        setPath("");
        setMissing(null);
      }
    } catch (err) {
      setProjectError(err instanceof Error ? err.message : "Could not add the project.");
      setMissing(null);
    } finally {
      setCreating(false);
    }
  }

  // Escape cancels the confirm row, unless the folder list took it first (it calls preventDefault).
  useEffect(() => {
    if (missing === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") setMissing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [missing]);

  // A drop on Refine and Start make the same move, so a failure shows the same way: in the error line above the
  // board, and on the tile when the backend stored a move error.
  async function moveCard(card: CardSummary, lane: Lane) {
    setDragging(null);
    setMoveError(null);
    try {
      const moved = await api.moveCard(card.id, { lane });
      if (looksLike<CardSummary>(moved)) setCards((prev) => upsert(prev, moved));
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : "Could not move the card.");
    }
  }

  const startIdea = (card: CardSummary) => moveCard(card, "refine");
  const removeCard = (card: CardSummary) => setCards((prev) => prev.filter((c) => c.id !== card.id));
  const openCard = (card: CardSummary) => navigate(`/cards/${card.id}`);

  function startDrag(card: CardSummary, event: DragEvent<HTMLElement>) {
    event.dataTransfer.setData("text/plain", card.id);
    event.dataTransfer.effectAllowed = "move";
    setDragging(card);
  }

  // The Projects filter narrows the rows and panels and the summary's counts; Board's own data stays whole.
  const shownProjects = projects.filter((project) => isShown(project.id));
  const shownCards = cards.filter((card) => isShown(card.projectId));
  const hiddenCards = cards.filter((card) => !isShown(card.projectId));
  const summary = boardSummary(projects.length, shownProjects.length, shownCards, hiddenCards);
  // By project's columns follow the panels shown (docs/specs/2026-11-29-by-project-columns-follow-the-number-of.md).
  const cols = panelColumns(shownProjects.length, fit);

  return (
    <div className={styles.page} data-layout={layout}>
      <Header />
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <h1 className={styles.title}>Board</h1>
          {projects.length > 0 ? <p className={styles.summary}>{summary}</p> : null}
          <div className={styles.switches}>
            <Segmented label="Board layout">
              <Button aria-pressed={layout === "lane"} onClick={() => chooseLayout("lane")}>
                By lane
              </Button>
              <Button aria-pressed={layout === "project"} onClick={() => chooseLayout("project")}>
                By project
              </Button>
            </Segmented>
            {layout === "lane" && !phone ? <Switch label="Compact" checked={compact} onChange={toggleCompact} /> : null}
          </div>
          <form
            className={styles.addProject}
            onSubmit={(event) => {
              event.preventDefault();
              void addProject();
            }}
          >
            <label className={styles.label} htmlFor="project-path">
              Project path
            </label>
            <ProjectPathInput
              id="project-path"
              value={path}
              placeholder="~/path/to/a/repo or an empty folder"
              onChange={(value) => {
                setPath(value);
                setMissing(null);
              }}
            />
            <Button type="submit" disabled={!path.trim()}>
              Add project
            </Button>
          </form>
        </div>
        {missing !== null ? (
          <div className={styles.confirm} role="group" aria-label="Create this folder" data-takes-escape>
            <p>{missing} doesn't exist. Create it and make it a git repo?</p>
            <div className={styles.confirmActions}>
              <Button compact variant="primary" disabled={creating} onClick={() => void addProject(true)}>
                Create folder
              </Button>
              <Button compact onClick={() => setMissing(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : projectError ? (
          <p className={styles.error} role="alert">
            {projectError}
          </p>
        ) : null}
        {moveError ? (
          <p className={styles.error} role="alert">
            {moveError}
          </p>
        ) : null}
        {loadError ? (
          <p className={styles.error} role="alert">
            {loadError}
          </p>
        ) : null}

        {layout === "lane" && phone ? (
          <LaneSections
            projects={shownProjects}
            cards={shownCards}
            allCards={cards}
            onOpen={openCard}
            onStart={startIdea}
            onDeleted={removeCard}
          />
        ) : layout === "lane" ? (
          <div className={styles.scroll}>
            <div className={styles.grid} data-compact={compact || undefined}>
              <div className={styles.bandRow}>
                <div />
                {PHASE_BANDS.map((band) => (
                  <div key={band.lanes[0]} className={styles.bandCell} data-span={band.lanes.length}>
                    {band.label ? (
                      <span className={styles.band} data-tone={band.tone}>
                        {band.label}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className={styles.headRow}>
                <div className={styles.headCell}>Projects</div>
                {LANES.map((lane) => (
                  <div
                    key={lane.id}
                    className={styles.headCell}
                    data-lane={lane.id}
                    // No card of a shown project is in it: its column narrows to its name (Board.module.css). Ideas
                    // keeps its width for the Add an idea field.
                    data-empty={(lane.id !== "ideas" && !shownCards.some((card) => card.lane === lane.id)) || undefined}
                    data-hands-off={!lane.withYou || undefined}
                    title={compact ? lane.who || undefined : undefined}
                  >
                    <span className={styles.laneName}>
                      <Icon name={`lanes.${lane.id}`} size={compact ? "md" : "lg"} className={styles.laneIcon} />
                      {lane.name}
                    </span>
                    {lane.who && !compact ? <span className={styles.who}>{lane.who}</span> : null}
                  </div>
                ))}
              </div>
              {shownProjects.map((project) => (
                <ProjectRow
                  key={project.id}
                  project={project}
                  cards={cards.filter((card) => card.projectId === project.id)}
                  compact={compact}
                  dragging={dragging}
                  onDragStart={startDrag}
                  onDragEnd={() => setDragging(null)}
                  onDrop={moveCard}
                  onOpen={openCard}
                  onStart={startIdea}
                  onBoard={applyBoard}
                  onDeleted={removeCard}
                  chats={chats.filter((chat) => chat.projectId === project.id)}
                  onChat={navigate}
                />
              ))}
            </div>
          </div>
        ) : (
          <div ref={panelsRef} className={styles.panels} data-cols={cols}>
            {shownProjects.map((project) => (
              <ProjectPanel
                key={project.id}
                project={project}
                cards={cards.filter((card) => card.projectId === project.id)}
                onOpen={openCard}
                onStart={startIdea}
                onBoard={applyBoard}
                onDeleted={removeCard}
                chats={chats.filter((chat) => chat.projectId === project.id)}
                onChat={navigate}
              />
            ))}
          </div>
        )}
        {loaded && projects.length === 0 && !loadError ? (
          <p className={styles.empty}>No projects yet. Add a git repository by its path to start.</p>
        ) : null}
      </main>
    </div>
  );
}
