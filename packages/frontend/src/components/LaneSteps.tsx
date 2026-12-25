import { Link } from "react-router";
import { LANES, type Lane } from "@hive/shared";
import type { IconName } from "../icons/icons";
import { Icon } from "./ui/Icon";
import styles from "./LaneSteps.module.css";

type Status = "past" | "current" | "future" | "skipped";

/** What the card's own stub carries: its state, lit for needs you, quiet for working, as global.css maps data-state. */
export type StubState = "needs-you" | "working" | "stopped" | "paused" | "dropped" | "done";

/**
 * A state's mark after the stub's name, and its word: the stub's tooltip says it, and screen readers hear it after the
 * lane's name ("Refine, Needs you"). On the card page this is the one place the state shows. Done needs neither: the
 * Done lane says it, except a Dropped card, whose Done stub says "Dropped" in grey.
 */
const STATE_MARK: Record<StubState, { icon: IconName; word: string } | null> = {
  "needs-you": { icon: "badges.needs-you", word: "Needs you" },
  working: { icon: "badges.working", word: "Working" },
  stopped: { icon: "badges.stopped", word: "Stopped" },
  paused: { icon: "badges.paused", word: "paused" },
  dropped: { icon: "badges.dropped", word: "Dropped" },
  done: null,
};

interface Props {
  current: Lane;
  /**
   * The track in miniature, for a Board tile, a mini tile and a Home entry: ten small stubs without names, the card's
   * own carrying its state's icon when `state` is given, a skipped lane dashed and struck through. It's drawn for the
   * eye, so screen readers skip it: the tile says its lane and state in words.
   */
  compact?: boolean;
  /**
   * The miniature as a slim bar without icons, for Home's entries on a phone and its mini tiles at every width: lanes
   * behind in muted ink, the card's own in its lamp, lanes to come faint, and a skipped lane a gap.
   */
  slim?: boolean;
  /** The miniature on a line of the Board: thin bars, with the card's own stub standing up from them, its icon in it. */
  line?: boolean;
  /**
   * On the card page: finished lanes link to themselves, and the lane being looked back at is `viewing`
   * (docs/specs/2026-11-27-card-lane-artifacts.md). Without it, the strip only shows where the card is.
   */
  viewing?: Lane | null;
  navigable?: boolean;
  /** Lanes the card passed or will pass without entering (see skippedLanes): struck through, never a link. */
  skipped?: Lane[];
  /**
   * The card page's location state, passed along by the strip's links so looking back at a lane keeps it
   * (docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md). A prop, not useLocation(): a tile renders the
   * strip outside any router.
   */
  linkState?: unknown;
  /**
   * The card's state, carried by its own stub: needs you lit, with the hand after the lane's name; working quiet, the
   * plain outline with the loader in secondary ink. Left out (an idea), the stub is only outlined. On the card page it
   * is the one place the state shows.
   */
  state?: StubState | null;
  /**
   * While a question waits, the question is the one lit thing on the page: the card's stub drops its lamp and its
   * colour, keeping its mark in secondary ink.
   */
  dim?: boolean;
  /** The miniature's tooltip ends with it: a queued card's place, "Queued · 2nd". */
  hint?: string | null;
}

/**
 * The coupon track, the hive's signature: the card's journey through the ten lanes as ten stubs, each lane's icon before
 * its name (docs/changelog/2026-12-03-skins-and-the-coupon-track-on-the-card-page.md). Lanes behind the card are filled
 * quietly and link back to themselves; the card's own stub carries its state, its mark after the name and its word in
 * the tooltip and for screen readers; lanes to come are an outline with a faint icon; a lane in `skipped`, behind the card or still to come, is a dashed
 * outline with its name struck through, and a hidden ", skipped" so it reads "Mockup, skipped". The icons are decorative, so every lane reads as its name. `compact` draws the lanes as a thin strip
 * without names or icons; the lane's name sits beside it there, so screen readers skip the strip.
 */
export function LaneSteps({
  current,
  compact = false,
  slim = false,
  line = false,
  viewing = null,
  navigable = false,
  skipped = [],
  linkState,
  state = null,
  dim = false,
  hint = null,
}: Props) {
  const currentIndex = LANES.findIndex((lane) => lane.id === current);
  const statusOf = (index: number): Status =>
    index !== currentIndex && skipped.includes(LANES[index]!.id)
      ? "skipped"
      : index < currentIndex
        ? "past"
        : index === currentIndex
          ? "current"
          : "future";

  if (compact) {
    const mark = state ? STATE_MARK[state] : null;
    const laneName = LANES[currentIndex]?.name ?? current;
    return (
      <ol className={styles.strip} data-slim={slim || undefined} data-line={line || undefined} aria-hidden="true" title={[laneName, mark?.word, hint].filter(Boolean).join(" · ")}>
        {LANES.map((lane, index) => {
          // A skipped lane (CardSummary.skipped on a tile), behind the card or still to come, is a dashed stub struck through,
          // as on the card page.
          const status = statusOf(index);
          const own = status === "current";
          return (
            <li
              key={lane.id}
              className={styles.segment}
              data-status={status}
              data-state={own && state ? state : undefined}
            >
              {own && mark && !slim ? <Icon name={mark.icon} size="sm" className={styles.segmentMark} /> : null}
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className={styles.steps} aria-label="Lanes" data-dim={dim || undefined} data-looking-back={viewing !== null || undefined}>
      {LANES.map((lane, index) => {
        const status = statusOf(index);
        const isViewing = viewing === lane.id;
        const icon = <Icon name={`lanes.${lane.id}`} size="md" className={styles.icon} />;
        const name = (
          <span className={styles.name} aria-current={isViewing ? "page" : undefined}>
            {lane.name}
          </span>
        );
        const mark = status === "current" && state ? STATE_MARK[state] : null;
        const markIcon = mark ? <Icon name={mark.icon} size="md" className={styles.mark} /> : null;
        const spoken = mark ? (
          <span className={styles.hidden}>
            , <span>{mark.word}</span>
          </span>
        ) : null;
        // Past lanes always link; the current lane links only as the way back from a past one.
        const target =
          !navigable || isViewing
            ? null
            : status === "past"
              ? { search: `?lane=${lane.id}` }
              : status === "current" && viewing !== null
                ? { search: "" }
                : null;
        return (
          <li
            key={lane.id}
            className={styles.step}
            data-status={status}
            data-state={status === "current" && state ? state : undefined}
            data-viewing={isViewing || undefined}
            aria-current={status === "current" ? "step" : undefined}
            title={mark ? `${lane.name} · ${mark.word}` : lane.name}
          >
            {/* The state's mark and word go inside the link when the stub is one (the way back from a finished lane), so
                the link's name carries the state: "Refine, Needs you". */}
            {target ? (
              <Link className={styles.link} to={target} state={linkState}>
                {icon}
                {name}
                {markIcon}
                {spoken}
              </Link>
            ) : (
              <>
                {icon}
                {name}
                {markIcon}
                {spoken}
              </>
            )}
            {status === "skipped" && <span className={styles.hidden}>, skipped</span>}
          </li>
        );
      })}
    </ol>
  );
}
