import { useId } from "react";
import {
  CARD_SIZE_NAME, SIZE_BY_NAME, minutesText, tokenCount, type CardDetail, type SizeStats,
} from "@hive/shared";
import { Chip } from "./ui/Chip";
import styles from "./CardSize.module.css";

interface Props {
  detail: Pick<CardDetail, "size" | "sizes">;
  /** What landed cards of each size took, once read; null until then. */
  stats: SizeStats | null;
  /** Where the band puts the chip: a phone's band is a grid. */
  className?: string;
}

/**
 * The card's size, a neutral chip after its title, at the end of the title's row on a wide window
 * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md).
 * It takes keyboard focus, and its hover card, which opens on hover and on focus as the title's does, says who gave the
 * size and why, and what past cards of that size took.
 */
export function CardSize({ detail, stats, className }: Props) {
  const id = useId();
  const size = detail.size;
  if (!size) return null;
  const name = CARD_SIZE_NAME[size.size];
  const lower = name.toLowerCase();
  const owner = [...(detail.sizes ?? [])].reverse().find((s) => s.by === "product-owner");
  const differs = size.by === "planner" && owner !== undefined && owner.size !== size.size;
  const stat = stats ? stats.sizes.find((s) => s.size === size.size) ?? null : undefined;
  return (
    <div className={[styles.wrap, className].filter(Boolean).join(" ")}>
      <Chip className={styles.chip} tabIndex={0} aria-describedby={id}>
        {name}
      </Chip>
      <div className={styles.box} role="tooltip" id={id}>
        <div className={styles.card}>
          <p className={styles.head}>
            {name}, by {SIZE_BY_NAME[size.by]}
          </p>
          <p>{size.reason}</p>
          {differs ? <p>The product owner said {CARD_SIZE_NAME[owner.size].toLowerCase()}.</p> : null}
          {stat === undefined ? null : stat === null ? (
            <p className={styles.muted}>No {lower} card has landed yet, so there&apos;s nothing to compare with.</p>
          ) : (
            <p className={styles.muted}>
              Past {lower} cards ({stat.cards} landed): about <span className={styles.figure}>{minutesText(stat.stayed)}</span>{" "}
              from Refine to Done, Claude working about <span className={styles.figure}>{minutesText(stat.worked)}</span> of
              it and waiting for you about <span className={styles.figure}>{minutesText(stat.waited)}</span>. About{" "}
              <span className={styles.figure}>{tokenCount(stat.tokens)}</span> tokens.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
