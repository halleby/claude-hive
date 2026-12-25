import { Fragment } from "react";
import { NO_DIFFERENCES, notSettled, type BriefDifference, type BriefDifferences, type SpecRetelling } from "@hive/shared";
import { Icon } from "./ui/Icon";
import styles from "./SpecSays.module.css";

interface Props {
  /** The blind reviewer's retelling, or null while the review hasn't stored one. */
  retelling: SpecRetelling | null;
  /** `briefDifferences()` of the spec. */
  differences: BriefDifferences;
  /**
   * `live`: the Spec lane, where an open difference waits for you. `back`: a look-back, where nothing waits. `home`:
   * a Home entry, without the Why and Settled lines.
   */
  place: "live" | "back" | "home";
  /** Home's grey section and its label, which the entry owns. */
  partClassName?: string;
  headClassName?: string;
  /** One of the two alone, for a Home entry, which folds each away by itself. Left out, both. */
  only?: "retelling" | "differences";
}

/** The count by the differences' heading: `None`, `2 · all settled`, `2 · 1 not settled`, or `Not listed`. */
export function countWords(differences: BriefDifferences): string {
  const open = notSettled(differences);
  if (typeof open !== "number") return "Not listed";
  const total = "items" in differences ? differences.items.length : 0;
  if (total === 0) return "None";
  return open === 0 ? `${total} · all settled` : `${total} · ${open} not settled`;
}

/** A spec with no `## Differences from the brief` section at all: `back` doesn't draw the part for it. */
const missingSection = (differences: BriefDifferences): boolean =>
  "error" in differences && differences.error === NO_DIFFERENCES;

export function DifferenceItem({ item, place }: { item: BriefDifference; place: Props["place"] }) {
  const open = item.settled === null;
  // Looked back at, nothing waits for you: an open difference is quiet.
  const waits = open && place !== "back";
  return (
    <li className={styles.item} data-settled={!waits}>
      <p className={styles.itemHead}>
        <Icon name={waits ? "badges.needs-you" : "laneActions.accept"} size="md" />
        <span className={styles.itemPart}>{item.part}</span>
        <span className={styles.state}>{open ? (place === "back" ? "Signed off as it is" : "Not settled") : "Settled"}</span>
      </p>
      <dl className={styles.words}>
        <dt>Brief</dt>
        <dd>“{item.brief}”</dd>
        <dt>Spec</dt>
        <dd>“{item.spec}”</dd>
      </dl>
      {place === "home" ? null : open ? (
        item.why !== null ? <p className={styles.why}>{item.why}</p> : null
      ) : (
        <p className={styles.why}>{item.settled}</p>
      )}
      {waits && place === "live" ? <p className={styles.why}>Sign off as it is, or reply in the chat to change it.</p> : null}
    </li>
  );
}

/**
 * What the spec really says: the blind reviewer's retelling, then the spec's differences from the brief
 * (docs/specs/2026-12-24-what-the-spec-really-says-before-sign-of.md). It draws nothing where `back` has neither.
 */
export function SpecSays({ retelling, differences, place, partClassName, headClassName, only }: Props) {
  const showRetelling = only !== "differences" && (place !== "back" || retelling !== null);
  const showDifferences = only !== "retelling" && (place !== "back" || !missingSection(differences));
  if (!showRetelling && !showDifferences) return null;
  const part = [styles.part, partClassName].filter(Boolean).join(" ");
  const head = [styles.head, headClassName].filter(Boolean).join(" ");
  const Wrap = place === "home" ? Fragment : "div";
  const wrapProps = place === "home" ? {} : { className: styles.block, "data-place": place };
  return (
    <Wrap {...wrapProps}>
      {showRetelling ? (
        <section className={part} aria-label="The reviewer's retelling">
          <h3 className={head}>The reviewer's retelling</h3>
          {retelling ? (
            <>
              <p className={styles.retelling} data-place={place}>{retelling.text}</p>
              <p className={styles.note}>The blind reviewer wrote this from the spec alone, before it read the code.</p>
              {retelling.current ? null : <p className={styles.note}>The spec has changed since the reviewer read it.</p>}
            </>
          ) : (
            <p className={styles.waiting}>The blind review writes its retelling here when it runs.</p>
          )}
        </section>
      ) : null}
      {showDifferences ? (
        <section className={part} aria-label="Differences from the brief">
          <h3 className={head}>
            Differences from the brief<span className={styles.count}>{countWords(differences)}</span>
          </h3>
          {"error" in differences ? (
            // Looked back at, the spec is signed off already: no Sign off to press.
            <p className={styles.error}>{differences.error}{place === "back" ? null : " Read the spec, then press Sign off."}</p>
          ) : (
            <>
              <p className={styles.note}>The spec writer lists each point the brief settled that the spec decides differently.</p>
              {differences.items.length === 0 ? (
                <p className={styles.none}>
                  <Icon name="laneActions.accept" size="md" />
                  The spec decides nothing differently from the brief.
                </p>
              ) : (
                <ul className={styles.list} data-place={place}>
                  {differences.items.map((item, i) => (
                    <DifferenceItem key={i} item={item} place={place} />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      ) : null}
    </Wrap>
  );
}
