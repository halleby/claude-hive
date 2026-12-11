import { Link } from "react-router";
import { LANES, stillWaits, type ChainEntry, type WaitLink } from "@hive/shared";
import { chainItems } from "./deleteText";
import { Chip } from "./ui/Chip";
import { Icon } from "./ui/Icon";
import styles from "./WaitsForLine.module.css";

interface Props {
  link: WaitLink;
  /** The card page after Start: "Waited for <title>", with its lane, or "on main" once it landed. */
  waited?: boolean;
  /** A Board tile's line: two lines at most, cut with an ellipsis, the whole in its title, and no lane chip. */
  tile?: boolean;
}

const laneName = (lane: string) => LANES.find((l) => l.id === lane)?.name ?? lane;

/**
 * What an idea waits for, or waited for (docs/specs/2026-12-01-ideas-that-wait-for-another-card-and-pha.md, Where a
 * waiting idea shows it): shared by the tile, the Ideas page and the card page. The title links to the card. A deleted
 * card means one that landed, so a ready idea says so without a title; an idea that has started says nothing then.
 */
export function WaitsForLine({ link, waited = false, tile = false }: Props) {
  const title = link.title === null ? null : <Link to={`/cards/${link.id}`}>{link.title}</Link>;
  if (waited) {
    if (title === null) return null;
    return (
      <p className={styles.line}>
        <Icon name="badges.waits-for" size="sm" className={styles.icon} />
        <span>Waited for {title}</span>
        {/* A card that landed with a step still owed is on main too. */}
        {link.lane === "done" || link.landed ? (
          <span className={styles.ready}>
            <Icon name="lanes.done" size="sm" className={styles.done} /> on main
          </span>
        ) : link.lane ? (
          <Chip>{laneName(link.lane)}</Chip>
        ) : null}
      </p>
    );
  }
  if (stillWaits(link)) {
    return (
      <p className={styles.line} data-tile={tile || undefined} title={tile ? `Waits for ${link.title}` : undefined}>
        <Icon name="badges.waits-for" size="sm" className={styles.icon} />
        <span>Waits for {title}</span>
        {link.lane && !tile ? <Chip>{laneName(link.lane)}</Chip> : null}
      </p>
    );
  }
  return (
    <p className={styles.line} data-ready>
      <Icon name="lanes.done" size="sm" className={styles.done} />
      <span className={styles.ready}>{title === null ? "The card it waited for is on main" : <>{title} is on main</>}</span>
    </p>
  );
}

/** The ideas a Delete question names: they go with the card. */
export function ChainList({ chain }: { chain: readonly ChainEntry[] }) {
  if (chain.length === 0) return null;
  return (
    <ul className={styles.chain} aria-label="Ideas deleted too">
      {chainItems(chain).map((item, i) => (
        <li key={chain[i]?.id ?? item}>{item}</li>
      ))}
    </ul>
  );
}
