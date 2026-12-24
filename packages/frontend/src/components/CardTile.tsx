import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import { LANES, startWaitReason, waitsLeft, type CardSummary, type DeletedWith, type ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { cardBadge, inProgress, queueLabel, STATE_ICON, stubStateOf } from "./cardBadge";
import { showBinned } from "./binned";
import { backFromBin } from "./binText";
import { deleteQuestion } from "./deleteText";
import { limitWaitLine, restartWaitLine } from "./waitWords";
import { WaitText } from "./ActivityLine";
import { Icon } from "./ui/Icon";
import { LaneSteps } from "./LaneSteps";
import { PausedSince } from "./PausedSince";
import { ChainList, WaitsForLine } from "./WaitsForLine";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { OpenMockupLink } from "./OpenMockupLink";
import { ProjectMark } from "./ui/ProjectMark";
import styles from "./CardTile.module.css";

interface Props {
  card: CardSummary;
  onOpen?: (card: CardSummary) => void;
  /** Given only where an idea can be dropped on Refine (By lane): without it, no tile is draggable. */
  onDragStart?: (card: CardSummary, event: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
  /** The card was deleted from this tile. */
  onDeleted?: (card: CardSummary) => void;
  /** Show the lane's name before the track, where no column names the lane (By project). */
  showLane?: boolean;
  /** The card's project, small above the title, where no row or panel names it: the phone's By lane. */
  project?: Pick<ProjectSummary, "name" | "color" | "icon">;
  /** Start an idea: the same move to Refine as the drag. Shown on ideas only. */
  onStart?: (card: CardSummary) => Promise<void>;
  /** The smaller tile of Board's Compact By lane: the pill as its mark alone, the full title as the title's tooltip. */
  compact?: boolean;
  /**
   * What Delete does to the ideas that wait for this card (`deletedWith`): the question names both groups, and sends only
   * the ids in `goes`.
   */
  deletedWith?: DeletedWith;
}

const NO_IDEAS: DeletedWith = { goes: [], stays: [] };

export function CardTile({ card, onOpen, onDragStart, onDragEnd, onDeleted, showLane = false, project, onStart, compact = false, deletedWith = NO_IDEAS }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // An idea that waits for another card can't start, so it can't be dragged to Refine either.
  const left = card.lane === "ideas" ? waitsLeft(card.waitsFor) : [];
  const waits = left.length > 0;
  const waitReason = waits ? startWaitReason(left.map((link) => link.title!)) : undefined;
  const draggable = card.lane === "ideas" && !waits && !confirming && onDragStart !== undefined;
  const startable = card.lane === "ideas" && onStart !== undefined;
  const badge = cardBadge(card);
  const queued = queueLabel(card);
  const waitLine = limitWaitLine(card.waiting) ?? restartWaitLine(card.waiting);
  const waitIcon = card.waiting?.kind === "restart" ? "badges.restart-wait" : "badges.limit-wait";
  const laneName = LANES.find((lane) => lane.id === card.lane)?.name ?? card.lane;
  // The tile's state, for the rail and the state's icon that Card state can tick: gray once it has landed, and none
  // for an idea.
  const state = badge?.tone ?? (card.lane === "done" ? "done" : undefined);
  // "Dropped" is no Card state mark: it always shows, in words with its icon, since a card in Done has no track to say it.
  const dropped = badge?.tone === "dropped";
  const stateIcon = badge && !dropped ? STATE_ICON[badge.tone] : undefined;

  async function start() {
    if (!onStart) return;
    setStarting(true);
    try {
      await onStart(card);
    } finally {
      setStarting(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { entry } = await api.deleteCard(card.id, deletedWith.goes.map((idea) => idea.id));
      showBinned(entry);
      onDeleted?.(card);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the card.");
      setDeleting(false);
    }
  }

  // A click on the tile opens the card unless it is on a control (the title opens it itself) or ends a
  // text selection made on this tile (docs/specs/2026-11-29-open-a-card-from-its-title-in-for-you-an.md).
  function openFromTile(event: MouseEvent<HTMLElement>) {
    if (!onOpen) return;
    const control = (event.target as Element).closest("button, a, input, textarea, select, [data-tile-keep]");
    if (control && event.currentTarget.contains(control)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
    onOpen(card);
  }

  // Escape closes the question with nothing done, wherever the focus is.
  useEffect(() => {
    if (!confirming || deleting) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setConfirming(false);
      setDeleteError(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming, deleting]);

  return (
    <article
      className={styles.tile}
      data-state={state}
      data-compact={compact || undefined}
      data-draggable={draggable || undefined}
      data-opens={onOpen ? true : undefined}
      onClick={openFromTile}
      draggable={draggable}
      onDragStart={draggable ? (event) => onDragStart?.(card, event) : undefined}
      onDragEnd={draggable ? () => onDragEnd?.() : undefined}
    >
      {project ? (
        <span className={styles.project}>
          {/* The project's mark on a card: when Card state ticks Project mark. Its name always shows. */}
          <span className={styles.projectMark} data-card-mark="project">
            <ProjectMark size="sm" color={project.color} icon={project.icon} />
          </span>
          {project.name}
        </span>
      ) : null}
      {/* Every card opens, an idea too: its page is where its title and text are edited
          (docs/specs/2026-11-27-card-lane-artifacts.md). The title wraps to two lines at most, its whole text in the
          tooltip. */}
      <button
        type="button"
        className={styles.title}
        title={compact ? card.title : undefined}
        onClick={() => onOpen?.(card)}
      >
        {/* Icon by title (Settings' Card state): the state's icon before the title; under Lit track too on a card
            with no track (an idea), which has no stub to light. Decorative: the pill, kept for screen readers under
            every mix, says the state's word. */}
        {stateIcon ? (
          <span className={styles.stateIcon} data-card-mark="icon" data-untracked={!inProgress(card) || undefined}>
            <Icon name={stateIcon} size="md" />
          </span>
        ) : null}
        <span className={styles.titleText} title={compact ? undefined : card.title}>
          {card.title}
        </span>
      </button>
      {/* A Mockup card's link, straight under the title (docs/specs/2026-12-24-one-mockup-link-with-the-versions-toggle.md,
          The Board tile). The tile's click skips an anchor, so it opens the mockup and not the card. */}
      {card.lane === "mockup" && card.mockup?.current ? (
        <OpenMockupLink cardId={card.id} mockup={card.mockup} className={styles.mockupLink} />
      ) : null}
      {card.lane === "ideas" ? <WaitsForLine links={card.waitsFor} ownProjectId={card.projectId} place="tile" /> : null}
      {/* The lane's name above the track, on a By project tile: every track then starts at the tile's edge, so tracks
          line up down a panel and keep room for the state's icon. */}
      {showLane ? <span className={styles.laneName}>{laneName}</span> : null}
      {confirming ? (
        <div className={styles.confirm} data-tile-keep data-takes-escape role="group" aria-label="Delete this card">
          <p className={styles.question}>{deleteQuestion(card, "tile", deletedWith.goes)}</p>
          <ChainList deletedWith={deletedWith} ownProjectId={card.projectId} />
          <p className={styles.question}>{backFromBin(deletedWith.goes.length)}</p>
          <div className={styles.actions}>
            <Button size="sm" variant="danger" disabled={deleting} onClick={() => void remove()}>
              {deleting ? "Deleting…" : "Delete"}
            </Button>
            <Button size="sm" disabled={deleting} onClick={() => { setConfirming(false); setDeleteError(null); }}>
              Cancel
            </Button>
          </div>
          {deleteError ? (
            <p className={styles.error} role="alert">
              {deleteError}
            </p>
          ) : null}
        </div>
      ) : (
        <div className={styles.meta}>
          {/* Start sits at the left and Delete at the far right, so aiming for one doesn't hit the other. */}
          {startable ? (
            <Button
              size="sm"
              icon="laneActions.start"
              className={styles.start}
              disabled={starting || waits}
              title={waitReason}
              onClick={() => void start()}
            >
              Start
            </Button>
          ) : null}
          {/* The coupon track, on a card in progress only: an idea and a landed card say where they are by their lane.
              With Lit track ticked, the default, its own stub carries the state; without it the track only marks the
              lane. */}
          {inProgress(card) ? (
            <LaneSteps current={card.lane} compact state={stubStateOf(card)} hint={queued} skipped={card.skipped ?? []} />
          ) : null}
          {/* Compact's pill is its mark alone, the same size on every tile, so it sits after the track and the
              tracks still line up. */}
          {badge && compact && !dropped ? (
            <Badge
              markOnly
              tone={badge.tone}
              data-card-mark="pill"
              aria-label={queued ? `${badge.label} · ${queued}` : badge.label}
              title={queued ? `${badge.label} · ${queued}` : badge.label}
            >
              {badge.label}
            </Badge>
          ) : null}
          {dropped ? <Badge size="sm" tone="dropped" className={styles.pill}>{badge.label}</Badge> : null}
          <button type="button" className={styles.delete} onClick={() => setConfirming(true)}>
            Delete
          </button>
        </div>
      )}
      {/* The pill: shown when Card state ticks Pill, on its own line so it never shortens the track, and kept for
          screen readers otherwise (global.css, data-card-mark), where it takes no room. */}
      {badge && !compact && !dropped && !confirming ? (
        <Badge size="sm" tone={badge.tone} data-card-mark="pill" className={styles.pill}>
          {badge.label}
        </Badge>
      ) : null}
      {queued && !compact && !confirming ? <span className={styles.queued}>{queued}</span> : null}
      {card.paused && !compact && !confirming ? (
        <p className={styles.paused}>
          <PausedSince since={card.paused.since} />
        </p>
      ) : null}
      {waitLine ? (
        <p className={styles.waiting}>
          <Icon name={waitIcon} size="sm" className={styles.waitingIcon} />
          <span>
            <WaitText text={waitLine} />
          </span>
        </p>
      ) : null}
      {card.moveError ? (
        <p className={styles.error} role="alert">
          {card.moveError}
        </p>
      ) : null}
    </article>
  );
}
