import { Link } from "react-router";
import { LANES, type Lane } from "@hive/shared";
import { Icon } from "./ui/Icon";
import styles from "./LaneSteps.module.css";

type Status = "past" | "current" | "future" | "skipped";

interface Props {
  current: Lane;
  /** A thin strip without names, for a tile on the Board By project. */
  compact?: boolean;
  /**
   * On the card page: finished lanes link to themselves, and the lane being looked back at is `viewing`
   * (docs/specs/2026-11-27-card-lane-artifacts.md). Without it, the strip only shows where the card is.
   */
  viewing?: Lane | null;
  navigable?: boolean;
  /** Lanes the card passed without entering (see skippedLanes): struck through, never a link. */
  skipped?: Lane[];
  /**
   * The card page's location state, passed along by the strip's links so looking back at a lane keeps it
   * (docs/specs/2026-11-28-back-to-for-you-after-a-lane-action.md). A prop, not useLocation(): a tile renders the
   * strip outside any router.
   */
  linkState?: unknown;
}

/**
 * The lanes as a segmented strip, each lane's icon before its name: past lanes are links, the card's own lane is
 * selected, coming lanes are muted with a faint icon, and a past lane in `skipped` has a faint icon and its name struck
 * through, with a hidden ", skipped" so it reads "Mockup, skipped". The icons are decorative, so every other lane reads
 * as its name. `compact` draws the lanes as a thin strip without names or icons; the lane's name sits beside it there,
 * so screen readers skip the strip.
 */
export function LaneSteps({
  current,
  compact = false,
  viewing = null,
  navigable = false,
  skipped = [],
  linkState,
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
    return (
      <ol className={styles.strip} aria-hidden="true">
        {LANES.map((lane, index) => {
          // The thin strip stays as it was: a skipped lane is drawn as a passed one.
          const status = statusOf(index);
          const drawn = status === "skipped" ? (index < currentIndex ? "past" : "future") : status;
          return <li key={lane.id} className={styles.segment} data-status={drawn} />;
        })}
      </ol>
    );
  }

  return (
    <ol className={styles.steps} aria-label="Lanes">
      {LANES.map((lane, index) => {
        const status = statusOf(index);
        const isViewing = viewing === lane.id;
        const icon = <Icon name={`lanes.${lane.id}`} size="md" className={styles.icon} />;
        const name = (
          <span className={styles.name} aria-current={isViewing ? "page" : undefined}>
            {lane.name}
          </span>
        );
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
            data-viewing={isViewing || undefined}
            aria-current={status === "current" ? "step" : undefined}
          >
            {target ? (
              <Link className={styles.link} to={target} state={linkState}>
                {icon}
                {name}
              </Link>
            ) : (
              <>
                {icon}
                {name}
              </>
            )}
            {status === "skipped" && <span className={styles.hidden}>, skipped</span>}
          </li>
        );
      })}
    </ol>
  );
}
