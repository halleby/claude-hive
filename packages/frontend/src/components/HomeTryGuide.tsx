import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { CardDetail, TickMark, VerifyBullet } from "@hive/shared";
import { api } from "../api/client";
import { EntryFold } from "./EntryParts";
import { outcomeParts, outcomeSection } from "./outcome";
import { Markdown } from "./ui/Markdown";
import { testGuide, type GuideBullet } from "./verifyGuide";
import entry from "./ForYouEntry.module.css";
import styles from "./TestGuide.module.css";

interface Props {
  cardId: string;
  /** The card is read once this is true, when the entry first opens. */
  open: boolean;
  /** Changes when the card came back to Try it, so its guide is read again. */
  visit: string;
  cardPath: string;
  linkState?: unknown;
}

/**
 * What to try, on Home (docs/changelog/2026-12-25-home-that-leads.md): the bullets that are yours, with Pass and Fail,
 * then what the automated checks covered, the test data and the decisions made for you, each one line until you open
 * it. The ticks are the card page's own. The words that send a card back are written there, so a Fail links to it.
 */
export function HomeTryGuide({ cardId, open, visit, cardPath, linkState }: Props) {
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [ticks, setTicks] = useState<Record<string, TickMark>>({});
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = useRef<string | null>(null);

  useEffect(() => {
    if (!open || read.current === visit) return;
    read.current = visit;
    let live = true;
    setFailed(false);
    api.card(cardId).then(
      (card) => {
        if (!live) return;
        setDetail(card);
        setTicks(card.ticks);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
      // Closed or changed before the answer came: the next open reads it again.
      read.current = null;
    };
  }, [cardId, open, visit]);

  if (failed) {
    return (
      <p className={entry.appLine}>
        Couldn&apos;t load the test guide.{" "}
        <Link to={cardPath} state={linkState} className={entry.link}>
          Open the card
        </Link>
      </p>
    );
  }
  if (!detail) return open ? <p className={entry.appLine}>Loading what to try…</p> : null;

  const { verify } = outcomeParts(detail.spec?.text ?? null);
  const guide = testGuide(verify, detail.check);
  const outcome = verify.length === 0 ? outcomeSection(detail.spec?.text ?? null) : null;

  async function press(bullet: VerifyBullet, kind: TickMark) {
    const was = ticks[bullet.key] ?? null;
    const mark = was === kind ? null : kind;
    const put = (value: TickMark | null) =>
      setTicks((current) => {
        const next = { ...current };
        if (value === null) delete next[bullet.key];
        else next[bullet.key] = value;
        return next;
      });
    setError(null);
    put(mark);
    try {
      await api.setTick(cardId, { bullet: bullet.key, mark });
    } catch (err) {
      put(was);
      setError(err instanceof Error ? err.message : "Could not save the tick.");
    }
  }

  const list = (bullets: GuideBullet[]) => (
    <ol className={styles.list}>
      {bullets.map(({ bullet, n, reason }) => {
        const mark = ticks[bullet.key] ?? null;
        return (
          <li key={bullet.key} value={n} className={styles.item}>
            <span className={styles.ticks} role="group" aria-label={`Check ${n}`}>
              {(["pass", "fail"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={styles.tick}
                  data-kind={kind}
                  aria-pressed={mark === kind}
                  onClick={() => void press(bullet, kind)}
                >
                  {kind === "pass" ? "Pass" : "Fail"}
                </button>
              ))}
            </span>
            <div className={styles.text}>
              <Markdown>{bullet.markdown}</Markdown>
              {reason ? (
                <span className={styles.reason}>
                  <Markdown variant="inline">{reason}</Markdown>
                </span>
              ) : null}
              {mark === "fail" ? (
                <span className={styles.note}>
                  Say what failed on the card, and send it back:{" "}
                  <Link to={cardPath} state={linkState} className={entry.link}>
                    Open the card
                  </Link>
                </span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );

  const seed = detail.seed ?? null;
  return (
    <>
      <section className={styles.section} aria-label="Yours to try">
        <h4 className={entry.whatYouGetLabel}>Yours to try</h4>
        {guide.yours.length > 0 ? (
          list(guide.yours)
        ) : outcome ? (
          <Markdown>{outcome}</Markdown>
        ) : (
          <p className={entry.appLine}>
            {verify.length === 0 ? "The spec lists nothing to try." : "Nothing: the automated checks covered every bullet."}
          </p>
        )}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </section>
      {guide.passed.length > 0 ? (
        <EntryFold title={`The tester passed ${guide.passed.length}`} summary={`Check round ${guide.round}`}>
          {list(guide.passed)}
        </EntryFold>
      ) : null}
      {guide.covered.length > 0 ? (
        <EntryFold title={`Tests check ${guide.covered.length}`} summary={`Check round ${guide.check}`}>
          {list(guide.covered)}
        </EntryFold>
      ) : null}
      {seed && seed.state !== "running" && seed.state !== "none" ? (
        <EntryFold title="Test data" summary={seed.state === "ready" ? (seed.summary ?? "Ready") : "Didn't finish"}>
          {seed.summary ? <p>{seed.summary}</p> : null}
          {seed.made.length > 0 ? (
            <ul className={entry.whatYouGetList}>
              {seed.made.map((made, i) => (
                <li key={i}>{made}</li>
              ))}
            </ul>
          ) : null}
          {seed.reason ? <p>{seed.reason}</p> : null}
        </EntryFold>
      ) : null}
      {detail.decisions.length > 0 ? (
        <EntryFold title={`Decided for you: ${detail.decisions.length}`}>
          <ul className={entry.whatYouGetList}>
            {detail.decisions.map((decision) => (
              <li key={decision.id}>
                {decision.what}
                {decision.alternative ? <> Instead of: {decision.alternative}</> : null}
              </li>
            ))}
          </ul>
        </EntryFold>
      ) : null}
    </>
  );
}
