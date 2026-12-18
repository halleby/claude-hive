import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { cardTotals } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents } from "../api/events";
import { approxDollars } from "./tokenWords";
import { Icon } from "./ui/Icon";
import { IconButton } from "./ui/IconButton";
import styles from "./CardMenu.module.css";

interface Props {
  cardId: string;
  /** The card's own session count, which the menu starts from. */
  sessionCount: number;
  /** Delete card was chosen; the menu has already closed. */
  onDelete: () => void;
  /**
   * Park was chosen; the menu has already closed. Park is listed only when this is given: the card page gives it for a
   * card in Refine through Try it (docs/specs/2026-12-03-park-moves-into-the-card-s-menu.md).
   */
  onPark?: () => void;
  /**
   * Drop was chosen; the menu has already closed. Listed only when this is given: the card page gives it for a card in
   * Refine through Ship that isn't on main (docs/specs/2026-12-16-way-out-for-stopped-cards.md, Drop).
   */
  onDrop?: () => void;
  /** Pause was chosen; the menu has already closed. Listed only when given: on a phone, where the lane bar has no Pause. */
  onPause?: () => void;
  /** Why Pause is greyed, or null while it can be pressed. */
  pauseReason?: string | null;
  /** Park's or Delete's call is running: both items are greyed, so the running question stays up. */
  busy?: boolean;
}

/**
 * The ☰ at the end of the card page's top band: History, Sessions with its count, Tokens with the card's dollars, then
 * Park, from Refine through Try it, and Delete card, each with its icon. Park and Delete are card controls, not lane
 * actions: the band asks their questions.
 * A disclosure with links in it, like the header's ☰, not an ARIA menu. The session count starts from the card's own and
 * reads the list again when a turn starts, so a new review or round shows, and when a session it doesn't know yet sends
 * an update, since background setup starts no turn on the card. History shows on every card; a card with no session
 * lists only History and Delete card (docs/specs/2026-12-01-a-card-s-lane-history-with-times.md).
 */
export function CardMenu({ cardId, sessionCount, onDelete, onPark, onDrop, onPause, pauseReason = null, busy = false }: Props) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(sessionCount);
  const [spent, setSpent] = useState<string | null>(null);
  const known = useRef<Set<string> | null>(null);
  const loading = useRef(false);
  useEffect(() => setCount(sessionCount), [sessionCount]);
  useEffect(() => {
    known.current = null;
  }, [cardId]);

  const reload = () => {
    if (loading.current) return;
    loading.current = true;
    api.sessions(cardId).then(
      (list) => {
        known.current = new Set(list.map((s) => s.id));
        setCount(list.length);
      },
      () => {},
    ).finally(() => {
      loading.current = false;
    });
  };

  useHiveEvents((event) => {
    if (event.type === "turn.started" && event.cardId === cardId) reload();
    else if (event.type === "session.updated" && event.cardId === cardId && !known.current?.has(event.sessionId)) reload();
  });

  // The dollars are read each time the menu opens; nothing shows until they arrive, and nothing when the read fails.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setSpent(null);
    api.tokens(cardId).then(
      (tokens) => {
        // Nothing recorded yet shows no figure, never ≈ $0.00.
        const totals = cardTotals(tokens);
        if (alive) setSpent(totals.turns.recorded > 0 ? approxDollars(totals.dollars) : null);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [open, cardId]);

  // A click anywhere outside closes it.
  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const base = `/cards/${encodeURIComponent(cardId)}`;
  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      // Open, it takes Esc before the chat does (docs/specs/2026-12-01-esc-stops-a-chat-s-reply.md).
      data-takes-escape={open || undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        wrapRef.current?.querySelector("button")?.focus();
      }}
      // Tab past its last item closes it, as a click outside does.
      onBlur={(event) => {
        if (open && event.relatedTarget && !wrapRef.current?.contains(event.relatedTarget as Node)) setOpen(false);
      }}
    >
      <IconButton
        className={styles.button}
        aria-label="Card menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="navigation.card-menu" />
      </IconButton>
      {open && (
        <ul id={listId} className={styles.list}>
          <li>
            <Link to={`${base}/history`} className={styles.item} onClick={() => setOpen(false)}>
              <Icon name="navigation.history" className={styles.itemIcon} />
              <span className={styles.itemName}>History</span>
              <span className={styles.itemNote}>Every lane it&apos;s been in, with times</span>
            </Link>
          </li>
          {count > 0 ? (
            <>
              <li>
                <Link to={`${base}/sessions`} className={styles.item} onClick={() => setOpen(false)}>
                  <Icon name="navigation.sessions" className={styles.itemIcon} />
                  <span className={styles.itemName}>Sessions</span>
                  <span className={styles.itemFigure}>{count}</span>
                  <span className={styles.itemNote}>Every session this card ran</span>
                </Link>
              </li>
              <li>
                <Link to={`${base}/tokens`} className={styles.item} onClick={() => setOpen(false)}>
                  <Icon name="navigation.tokens" className={styles.itemIcon} />
                  <span className={styles.itemName}>Tokens</span>
                  {spent ? <span className={styles.itemFigure}>{spent}</span> : null}
                  <span className={styles.itemNote}>What they used, by lane and round</span>
                </Link>
              </li>
            </>
          ) : null}
          <li className={styles.rule} role="separator" />
          {onPause ? (
            <li>
              <button
                type="button"
                className={styles.item}
                disabled={busy || pauseReason !== null}
                onClick={() => {
                  setOpen(false);
                  onPause();
                }}
              >
                <Icon name="laneActions.pause" className={styles.itemIcon} />
                <span className={styles.itemName}>Pause</span>
                <span className={styles.itemNote}>{pauseReason ?? "Stops it where it stands, until you resume"}</span>
              </button>
            </li>
          ) : null}
          {onPark ? (
            <li>
              <button
                type="button"
                className={styles.item}
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  onPark();
                }}
              >
                <Icon name="cardControls.park" className={styles.itemIcon} />
                <span className={styles.itemName}>Park</span>
                <span className={styles.itemNote}>Back to Ideas, its work kept on its branch</span>
              </button>
            </li>
          ) : null}
          {onDrop ? (
            <li>
              <button
                type="button"
                className={styles.item}
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  onDrop();
                }}
              >
                <Icon name="cardControls.drop" className={styles.itemIcon} />
                <span className={styles.itemName}>Drop</span>
                <span className={styles.itemNote}>Done as Dropped, its branch kept for a while</span>
              </button>
            </li>
          ) : null}
          <li>
            <button
              type="button"
              className={styles.item}
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
            >
              <Icon name="cardControls.delete" className={styles.itemIcon} />
              <span className={styles.itemName}>Delete card</span>
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
