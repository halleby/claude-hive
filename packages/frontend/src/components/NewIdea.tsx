import { useEffect, useId, useMemo, useRef, useState } from "react";
import { joinImages, type CardSummary, type NewCardBody, type ProjectSummary, type WaitLink } from "@hive/shared";
import { api, HttpError, NoAnswerError } from "../api/client";
import { useHiveEvents } from "../api/events";
import { useKeepFieldInView } from "./keepFieldInView";
import { readLastIdeaProject, rememberIdeaProject } from "./lastIdeaProject";
import { ImageField } from "./ImageTray";
import { usePhoneWidth } from "./phone";
import { useNewIdea, type NewIdeaPreset } from "./newIdeaContext";
import { useProjectFilter } from "./projectFilterContext";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { IconButton } from "./ui/IconButton";
import { TextBox } from "./ui/TextBox";
import { registerUnsent, takeUnsent } from "./unsentText";
import { ideaCommands } from "./hiveCommands";
import { useImageTray, WAIT_FOR_IMAGES } from "./useImageTray";
import { waitIds } from "./waitPicks";
import { WaitsForPicker } from "./WaitsForPicker";
import styles from "./NewIdea.module.css";
import { TextField } from "./ui/TextField";

/**
 * New idea in the header: a button and the small form under it (docs/specs/2026-11-27-board-by-project.md). The
 * projects load when the form opens; the board shows the new card through its own live events.
 */
/** What an add sends: the project, title and text. */
type Idea = Pick<NewCardBody, "projectId" | "title" | "text">;

/** How a request left the form: closed, held read-only (start failed, or no answer), or open to edit. */
type Outcome = "closed" | "held" | "open";

/** The hive answered with a refusal, so nothing was added. A failed fetch or a server error may come after the add. */
const refused = (err: unknown) => err instanceof HttpError && err.status < 500;

/**
 * What the no-answer line adds after its colon: nothing for a request with no answer at all, since the line already
 * says the hive didn't answer (docs/specs/2026-12-16-say-the-hive-isn-t-answering-instead-of.md); a server error's
 * message otherwise.
 */
const noAnswerReason = (err: unknown): string | null =>
  err instanceof NoAnswerError ? null : err instanceof Error ? err.message : "Could not add the idea.";

export function NewIdea() {
  const formId = useId();
  const phone = usePhoneWidth();
  const wrapRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const projectRef = useRef<HTMLSelectElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const { open, preset, openNewIdea, closeNewIdea } = useNewIdea();
  // Every project the board lists, and the ids the Projects filter showed when the form opened.
  const [allProjects, setAllProjects] = useState<ProjectSummary[] | null>(null);
  const [shownIds, setShownIds] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const tray = useImageTray({ keep: "new-idea" });
  const clearTray = tray.clear;
  // The cards the idea waits for (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md): the picker is
  // disabled until a project is chosen, and a change of project keeps the picks, since they may be of any project.
  const [pick, setPick] = useState<WaitLink[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Which button is running: only that one says "Starting…".
  const [startingBtn, setStartingBtn] = useState<"addStart" | "start" | null>(null);
  // The idea was added but didn't start (docs/specs/2026-11-30-add-start-in-new-idea.md): the form holds it read-only.
  const [startFailed, setStartFailed] = useState<{ cardId: string; reason: string } | null>(null);
  // Add & start had no answer, so the hive may have added the idea as `cardId`, the id the form gave it. The form
  // holds it read-only, and Add & start looks the card up before it adds anything, so the idea is never added twice.
  // `idea` is what was sent, which a second Add & start sends again.
  // `reason` is null when the request had no answer at all, and a server error's message otherwise.
  const [noAnswer, setNoAnswer] = useState<{ cardId: string; reason: string | null; idea: Idea } | null>(null);
  const held = startFailed !== null || noAnswer !== null;

  const startFailedRef = useRef(startFailed);
  startFailedRef.current = startFailed;
  const noAnswerRef = useRef(noAnswer);
  noAnswerRef.current = noAnswer;
  const presetRef = useRef(preset);
  presetRef.current = preset;
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;
  // Read when the form opens, so a filter changed while it's open doesn't fetch the list again.
  const { isShown } = useProjectFilter();
  const isShownRef = useRef(isShown);
  isShownRef.current = isShown;

  // What the board's field passes in replaces the form's project and title. An empty title is no title, so a field
  // pressed with nothing typed doesn't wipe one already typed here. Typed text is never touched. Only a preset made
  // while this form is mounted counts: one from before was for the previous page's form, and can still be there when
  // this one mounts, before that form's close has rendered.
  // A preset that comes while a request runs waits for its outcome, so it can't change what is being added: the
  // fields keep what was sent. `settle` hands it back once the outcome shows.
  const appliedNonce = useRef(preset.nonce);
  const running = useRef(false);
  const waitingPreset = useRef<NewIdeaPreset | null>(null);
  useEffect(() => {
    if (preset.nonce === appliedNonce.current) return;
    appliedNonce.current = preset.nonce;
    if (running.current) {
      waitingPreset.current = { projectId: preset.projectId, title: preset.title };
      return;
    }
    if (startFailedRef.current || noAnswerRef.current) {
      setStartFailed(null);
      setNoAnswer(null);
      setTitle("");
      setText("");
      clearTray();
    }
    if (preset.projectId) {
      setProjectId(preset.projectId);
    }
    if (preset.title) setTitle(preset.title);
  }, [preset]);

  // Unsent words survive a restart's reload (components/unsentText.ts): the title is kept here, the idea's text by its
  // TextBox, and both come back, once, the next time the form opens.
  const titleNow = useRef(title);
  titleNow.current = title;
  useEffect(() => registerUnsent("new-idea:title", () => titleNow.current).off, []);
  useEffect(() => {
    if (!open) return;
    const saved = takeUnsent("new-idea:title");
    if (saved !== null && titleNow.current === "") setTitle(saved);
  }, [open]);

  // Every page has its own header, so leaving a page closes the form, as it did before the provider held it open.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      closeNewIdea();
    };
  }, [closeNewIdea]);

  /** A request starts: presets wait until it ends. */
  function begin() {
    running.current = true;
    setAdding(true);
  }

  /**
   * A request ended with `outcome`. A preset that came meanwhile is opened now, as if it came just after: a form that
   * closed opens again with it, a held form ends as Close does, then takes it, and an open one takes it as it is.
   */
  function settle(outcome: Outcome) {
    running.current = false;
    setAdding(false);
    setStartingBtn(null);
    const next = waitingPreset.current;
    waitingPreset.current = null;
    if (!next || !mounted.current) return;
    if (outcome === "held") {
      setStartFailed(null);
      setNoAnswer(null);
      setError(null);
      setTitle("");
      setText("");
      clearTray();
    }
    openNewIdea(next);
  }

  useEffect(() => {
    if (!open) return;
    let current = true;
    // Read once per open, so an add in another tab doesn't move an open form's choice.
    const last = readLastIdeaProject();
    setAllProjects(null);
    setLoadError(null);
    api
      .board()
      .then((board) => {
        if (!current) return;
        // The projects the Projects filter shows, and the one passed in even when the filter hides it, so a hidden
        // project's Ideas page adds to its own project.
        const presetId = presetRef.current.projectId;
        const filtered = board.projects.filter((p) => isShownRef.current(p.id));
        const shown = board.projects.filter((p) => isShownRef.current(p.id) || p.id === presetId);
        setAllProjects(board.projects);
        setShownIds(new Set(filtered.map((p) => p.id)));
        // A project passed in (or chosen before) stays, unless it's hidden now. With none, the last idea's project is
        // chosen when the filter shows it, else the only project
        // (docs/changelog/2026-12-23-new-idea-remembers-its-last-project.md).
        setProjectId((chosen) =>
          chosen !== "" && shown.some((p) => p.id === chosen)
            ? chosen
            : last !== null && !presetId && filtered.some((p) => p.id === last)
            ? last
            : shown.length === 1
              ? (shown[0]?.id ?? "")
              : "",
        );
      })
      .catch((err) => {
        if (current) setLoadError(err instanceof Error ? err.message : "Could not load the projects.");
      });
    return () => {
      current = false;
    };
  }, [open]);

  // The options: what the filter showed when the form opened, plus the latest preset's project, in board order.
  const projects = useMemo(
    () =>
      allProjects === null ? null : allProjects.filter((p) => shownIds.has(p.id) || p.id === preset.projectId),
    [allProjects, shownIds, preset.projectId],
  );

  // Focus moves into the form once its fields exist.
  const count = projects?.length ?? 0;
  useEffect(() => {
    if (!open || count === 0) return;
    // The preset's project counts as chosen: its setProjectId hasn't rendered yet when this runs in the same commit.
    const chosen = !!presetRef.current.projectId || projectIdRef.current !== "" || count === 1;
    const target = !chosen ? projectRef.current : presetRef.current.title ? textRef.current : titleRef.current;
    target?.focus();
  }, [open, count, preset]);

  // The button that held focus is gone: focus moves to the held form's first button that isn't greyed, as the picker's
  // is, so Escape still reaches it.
  const heldKey = startFailed ? `failed:${startFailed.cardId}` : noAnswer ? `no-answer:${noAnswer.cardId}` : null;
  useEffect(() => {
    if (heldKey) wrapRef.current?.querySelector<HTMLElement>("form button:not(:disabled)")?.focus();
  }, [heldKey]);

  function hide() {
    closeNewIdea();
    setError(null);
    setStartFailed(null);
    setNoAnswer(null);
    wrapRef.current?.querySelector("button")?.focus();
  }

  // While an Add runs the form stays open: closing it then would let the late answer close a reopened form and wipe
  // its text, or leave an error behind for the next open.
  function close() {
    if (adding) return;
    if (held) {
      setTitle("");
      setText("");
      clearTray();
    }
    setPick([]);
    hide();
  }

  function clearAndHide() {
    setTitle("");
    setText("");
    clearTray();
    setPick([]);
    hide();
  }

  // The held idea started or went away elsewhere: the form closes as Close does. A start that failed meanwhile, or
  // failed again, shows its reason, with Start and Close.
  useHiveEvents((event) => {
    const cardId = startFailedRef.current?.cardId ?? noAnswerRef.current?.cardId;
    if (!cardId) return;
    if (
      (event.type === "card.updated" && event.card.id === cardId && event.card.lane !== "ideas") ||
      (event.type === "card.deleted" && event.cardId === cardId)
    ) {
      clearAndHide();
      return;
    }
    if (event.type === "card.updated" && event.card.id === cardId && event.card.moveError) {
      setNoAnswer(null);
      setStartFailed({ cardId, reason: event.card.moveError });
    }
  });

  /** The answer to an add: a card in Ideas after Add & start didn't start; anything else closes the form. */
  function added(card: CardSummary | undefined, start: boolean): Outcome {
    if (card) rememberIdeaProject(card.projectId);
    if (start && card && card.lane === "ideas") {
      setNoAnswer(null);
      setStartFailed({ cardId: card.id, reason: card.moveError ?? "" });
      return "held";
    }
    clearAndHide();
    return "closed";
  }

  async function add(start = false) {
    begin();
    setError(null);
    if (start) setStartingBtn("addStart");
    // Add & start gives the card its id, so an answer that's lost can be looked up instead of added again.
    const cardId = crypto.randomUUID();
    const idea: Idea = { projectId, title: title.trim(), text: joinImages(text, tray.ids) };
    // Add & start is greyed while a card is picked, so a start never carries a pick.
    const body: NewCardBody = start ? { ...idea, start: true, id: cardId } : pick.length > 0 ? { ...idea, waitsFor: waitIds(pick) } : idea;
    let outcome: Outcome = "open";
    try {
      outcome = added(await api.newCard(body), start);
    } catch (err) {
      // A refusal means nothing was added. No answer, or a crash, may have come after the add.
      if (start && !refused(err)) {
        setNoAnswer({ cardId, reason: noAnswerReason(err), idea });
        outcome = "held";
      } else {
        setError(err instanceof Error ? err.message : "Could not add the idea.");
      }
    } finally {
      settle(outcome);
    }
  }

  // Add & start again after no answer: the card is looked up first, and added only if it isn't there, with what the
  // first Add & start sent.
  async function addAgain() {
    if (!noAnswer) return;
    const { cardId, idea } = noAnswer;
    begin();
    setStartingBtn("addStart");
    let outcome: Outcome = "held";
    try {
      const found = await lookUp(cardId);
      // The first Add & start added it after all.
      if (found) rememberIdeaProject(found.projectId);
      if (!found) {
        outcome = added(await api.newCard({ ...idea, start: true, id: cardId }), true);
      } else if (found.lane !== "ideas") {
        clearAndHide();
        outcome = "closed";
      } else {
        try {
          await api.moveCard(cardId, { lane: "refine" });
          clearAndHide();
          outcome = "closed";
        } catch (err) {
          setNoAnswer(null);
          setStartFailed({ cardId, reason: err instanceof Error ? err.message : "Could not start the idea." });
        }
      }
    } catch (err) {
      setNoAnswer({ cardId, reason: noAnswerReason(err), idea });
    } finally {
      settle(outcome);
    }
  }

  // Start on the idea that was added but didn't start.
  async function startAdded() {
    if (!startFailed) return;
    begin();
    setStartingBtn("start");
    let outcome: Outcome = "held";
    try {
      await api.moveCard(startFailed.cardId, { lane: "refine" });
      clearAndHide();
      outcome = "closed";
    } catch (err) {
      setStartFailed({ cardId: startFailed.cardId, reason: err instanceof Error ? err.message : "Could not start the idea." });
    } finally {
      settle(outcome);
    }
  }

  // An idea needs a title; its text may be images alone, once they've all uploaded.
  const hasText = text.trim() !== "" || tray.ids.length > 0;
  const canAdd = projectId !== "" && title.trim() !== "" && hasText && !adding && !tray.busy;
  // The fields hold what was added: locked from the moment Add & start sends them, or Start sends their card on, so
  // nothing typed meanwhile shows as the idea. Plain Add leaves them as they are.
  const locked = held || startingBtn !== null;

  /** The card the form gave this id, or null when the hive has no such card. */
  async function lookUp(cardId: string): Promise<CardSummary | null> {
    try {
      return await api.card(cardId);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) return null;
      throw err;
    }
  }

  // On a phone the focused field is scrolled into view once the keyboard has settled.
  useKeepFieldInView(formRef, open);

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      // Open, it takes Esc before the chat does (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md).
      data-takes-escape={open || undefined}
      // Escape closes the form from anywhere in it, the button included, even before the projects have loaded.
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Handled here only: an open Delete question listens for Escape on the window, and must stay open.
        event.stopPropagation();
        close();
      }}
    >
      <Button
        // On a phone it is as quiet as ☰ beside it: the page's own main button is the one that's filled.
        variant={phone ? "ghost" : "primary"}
        compact
        icon="navigation.new-idea"
        className={styles.trigger}
        // On a phone the + alone, in a --target-touch square, named in words, so the header's usage meter has room.
        aria-label={phone ? "New idea" : undefined}
        data-icon-only={phone || undefined}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={() => (open ? close() : openNewIdea())}
      >
        {phone ? null : "New idea"}
      </Button>
      {/* A phone's sheet sits over a scrim: a tap on it closes the form, as Escape does. */}
      {open && phone ? <div className={styles.scrim} data-testid="new-idea-scrim" onClick={close} /> : null}
      {open && (
        <form
          ref={formRef}
          id={formId}
          className={styles.form}
          aria-label="New idea"
          // The phone's sheet covers most of the page, so it takes the page's colours, not the header's (tokens.css).
          data-page-colors={phone || undefined}
          onSubmit={(event) => {
            event.preventDefault();
            if (held) return;
            if (canAdd) void add();
          }}
        >
          {/* A phone's sheet: its name, and Cancel as a ✕, so Add and Add & start have the bottom row to themselves. */}
          {phone ? (
            <div className={styles.sheetHead}>
              <h2 className={styles.sheetTitle}>New idea</h2>
              {held ? null : (
                <IconButton className={styles.sheetClose} aria-label="Cancel" disabled={adding} onClick={close}>
                  <Icon name="navigation.close" />
                </IconButton>
              )}
            </div>
          ) : null}
          {/* The fields' box: on the phone it scrolls above the buttons, which stay at the form's bottom; above 40rem it
              lays out as if it weren't there (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md). */}
          <div className={styles.fields}>
            {loadError && (
              <p className={styles.error} role="alert">
                {loadError}
              </p>
            )}
            {!loadError && projects === null && <p className={styles.note}>Loading projects…</p>}
            {projects !== null && count === 0 && (
              <p className={styles.note}>There are no projects yet. Add one on the Projects page first.</p>
            )}
            {projects !== null && count > 0 && (
              <>
                <label className={styles.field}>
                  Project
                  <select
                    ref={projectRef}
                    className={styles.control}
                    value={projectId}
                    disabled={locked}
                    onChange={(event) => {
                      setProjectId(event.target.value);
                    }}
                  >
                    {count > 1 && <option value="">Choose a project</option>}
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  Title
                  <TextField
                    ref={titleRef}
                    className={styles.control}
                    value={title}
                    disabled={locked}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </label>
                <ImageField tray={tray} label="Idea" htmlFor={`${formId}-text`} className={styles.field} disabled={locked}>
                  <TextBox
                    id={`${formId}-text`}
                    keep="new-idea:text"
                    ref={textRef}
                    className={styles.control}
                    // Main's files, where the card's worktree will start; none until a project is chosen, though the
                    // wrapper is there from the start, so choosing one doesn't mount the box again.
                    files={{ source: projectId ? { projectId, from: "base" } : null, place: "below" }}
                    commands={ideaCommands(projectId ? { projectId } : undefined)}
                    rows={3}
                    placeholder="Two sentences is enough."
                    value={text}
                    disabled={locked}
                    onSend={() => void add()}
                    canSend={canAdd && !held}
                    onChange={(event) => setText(event.target.value)}
                  />
                </ImageField>
                {tray.busy ? <p className={styles.note}>{WAIT_FOR_IMAGES}</p> : null}
                <WaitsForPicker projectId={projectId || null} value={pick} onChange={setPick} disabled={locked} short />
                {startFailed && (
                  <p className={styles.error} role="alert">
                    Added to Ideas, but it didn't start: {startFailed.reason}
                  </p>
                )}
                {noAnswer && (
                  <>
                    <p className={styles.error} role="alert">
                      {noAnswer.reason === null
                        ? "The hive didn't answer, so the idea may be added already."
                        : `The hive didn't answer, so the idea may be added already: ${noAnswer.reason}`}
                    </p>
                    <p className={styles.note}>Add & start looks for it first, so it's never added twice.</p>
                  </>
                )}
                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
              </>
            )}
          </div>
          <div className={styles.actions}>
            {startFailed ? (
              <>
                <Button variant="primary" compact icon="laneActions.start" disabled={adding} onClick={() => void startAdded()}>
                  {startingBtn === "start" ? "Starting…" : "Start"}
                </Button>
                <Button compact disabled={adding} onClick={close}>
                  Close
                </Button>
              </>
            ) : noAnswer ? (
              <>
                <Button variant="primary" compact icon="laneActions.start" disabled={adding} onClick={() => void addAgain()}>
                  {startingBtn === "addStart" ? "Starting…" : "Add & start"}
                </Button>
                <Button compact disabled={adding} onClick={close}>
                  Close
                </Button>
              </>
            ) : (
              <>
                {projects !== null && count > 0 && (
                  <>
                    <Button type="submit" variant="primary" compact disabled={!canAdd}>
                      Add
                    </Button>
                    <Button compact icon="laneActions.start" disabled={!canAdd || pick.length > 0} onClick={() => void add(true)}>
                      {startingBtn === "addStart" ? "Starting…" : "Add & start"}
                    </Button>
                  </>
                )}
                {phone ? null : (
                  <Button compact disabled={adding} onClick={close}>
                    Cancel
                  </Button>
                )}
              </>
            )}
          </div>
          {pick.length > 0 && !held && <p className={styles.note}>Add & start is greyed until then.</p>}
        </form>
      )}
    </div>
  );
}
