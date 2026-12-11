import { Link } from "react-router";
import { stillWaits, waitedOnMain, waitsLeft, type ChainEntry, type DeletedWith, type WaitLink } from "@hive/shared";
import { staysSentence } from "./deleteText";
import { Icon } from "./ui/Icon";
import { WaitFrom, WaitWhere } from "./WaitParts";
import styles from "./WaitsForLine.module.css";

/** Where a list of waits shows: a Board tile, the Ideas page, or the idea's own card page, which only counts them. */
export type WaitsPlace = "tile" | "page" | "card";

interface Props {
  /** The cards the idea waits for, in `sortWaits`' order. */
  links: readonly WaitLink[];
  /** The idea's own project: only a card of another project shows its project. */
  ownProjectId: string;
  place?: WaitsPlace;
  /** The card page after Start: "Waited for", each card in one run, deleted cards left out. */
  waited?: boolean;
}

/** A card's name: its project when that's another one, then its title as a link. A gone card says so. */
function CardName({ link, ownProjectId }: { link: WaitLink; ownProjectId: string }) {
  if (link.title === null) return <>A deleted card</>;
  return (
    <>
      <WaitFrom project={link.project} ownProjectId={ownProjectId} />
      <Link to={`/cards/${link.id}`}>{link.title}</Link>
    </>
  );
}

/**
 * What an idea waits for, or waited for (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Where it
 * shows): shared by the tile, the Ideas page and the card page. One card is a line, several are a list under a count; the
 * idea's own card page only counts several, since its Waits for field lists them. A ready idea says its cards are on
 * main, and a deleted card inside a list reads "A deleted card", on main.
 */
export function WaitsForLine({ links, ownProjectId, place = "page", waited = false }: Props) {
  if (links.length === 0) return null;
  if (waited) {
    const kept = links.filter((link) => link.title !== null);
    if (kept.length === 0) return null;
    return (
      <div className={styles.band}>
        <Icon name="badges.waits-for" size="sm" className={styles.icon} />
        <span>Waited for</span>{" "}
        {kept.map((link) => (
          <span key={link.id} className={styles.bandItem}>
            <span className={styles.text}>
              <CardName link={link} ownProjectId={ownProjectId} />
            </span>{" "}
            <WaitWhere link={link} />
          </span>
        ))}
      </div>
    );
  }
  const left = waitsLeft(links);
  if (left.length === 0) {
    const only = links[0]!;
    return (
      <p className={styles.line} data-ready>
        <Icon name="lanes.done" size="sm" className={styles.done} />
        <span className={styles.ready}>
          {links.length > 1 ? (
            waitedOnMain(links.length)
          ) : only.title === null ? (
            "The card it waited for is on main"
          ) : (
            <>
              <CardName link={only} ownProjectId={ownProjectId} /> is on main
            </>
          )}
        </span>
      </p>
    );
  }
  // One card on a line of its own; a tile lists even one card, since its room is narrow.
  if (links.length === 1 && place !== "tile") {
    const only = links[0]!;
    return (
      <p className={styles.line} data-one>
        <Icon name="badges.waits-for" size="sm" className={styles.icon} />
        <span>
          Waits for <CardName link={only} ownProjectId={ownProjectId} />
        </span>
        <WaitWhere link={only} />
      </p>
    );
  }
  const landed = links.length - left.length;
  const head = links.length === 1 ? "Waits for" : `Waits for ${links.length} cards${landed ? ` · ${landed} on main` : ""}`;
  const headLine = (
    <p className={styles.line}>
      <Icon name="badges.waits-for" size="sm" className={styles.icon} />
      <span>{head}</span>
    </p>
  );
  if (place === "card") return headLine;
  return (
    <div className={styles.block} data-place={place}>
      {headLine}
      <ul className={styles.list} aria-label="Cards it waits for">
        {links.map((link) => (
          <li key={link.id} className={styles.item} data-main={!stillWaits(link) || undefined}>
            <span className={styles.text} title={link.title ?? undefined}>
              <CardName link={link} ownProjectId={ownProjectId} />
            </span>
            <WaitWhere link={link} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The card page's "Waiting for this card": the ideas that wait for it directly, its own project's first, each with its
 * project when that's another one, then how many more wait through them.
 */
export function WaitingForThisCard({ chain, ownProjectId }: { chain: readonly ChainEntry[]; ownProjectId: string }) {
  const direct = chain.filter((entry) => entry.through === null);
  if (direct.length === 0) return null;
  const own = (entry: ChainEntry) => (!entry.project || entry.project.id === ownProjectId ? 0 : 1);
  const shown = [...direct].sort((a, b) => own(a) - own(b));
  const more = chain.length - direct.length;
  return (
    <div className={styles.band}>
      <Icon name="badges.waits-for" size="sm" className={styles.icon} />
      <span>Waiting for this card</span>{" "}
      {shown.map((entry) => (
        <span key={entry.id} className={styles.bandItem}>
          <span className={styles.text}>
            <WaitFrom project={entry.project} ownProjectId={ownProjectId} />
            <Link to={`/cards/${entry.id}`}>{entry.title}</Link>
          </span>
        </span>
      ))}
      {more > 0 ? <span>{more} more after them</span> : null}
    </div>
  );
}

/** One group of a Delete question: the ideas, each with its project when that's another one and the idea it waits through. */
function ChainGroup({ chain, label, ownProjectId }: { chain: readonly ChainEntry[]; label: string; ownProjectId: string }) {
  if (chain.length === 0) return null;
  return (
    <ul className={styles.chain} aria-label={label}>
      {chain.map((entry) => (
        <li key={entry.id}>
          <WaitFrom project={entry.project} ownProjectId={ownProjectId} />
          {entry.through ? `${entry.title} (waits for ${entry.through.title})` : entry.title}
        </li>
      ))}
    </ul>
  );
}

/**
 * What a Delete question lists under its words (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Delete
 * and Remove project): the ideas that go with the card, which `deleteQuestion` introduced, then the ideas of other
 * projects that stay and lose the wait, with their own sentence. Either can be empty.
 */
export function ChainList({ deletedWith, ownProjectId = "" }: { deletedWith: DeletedWith; ownProjectId?: string }) {
  const { goes, stays } = deletedWith;
  return (
    <>
      <ChainGroup chain={goes} label="Ideas deleted too" ownProjectId={ownProjectId} />
      {stays.length > 0 ? <p className={styles.staysWords}>{staysSentence(stays.length)}</p> : null}
      <ChainGroup chain={stays} label="Ideas that stay" ownProjectId={ownProjectId} />
    </>
  );
}
