import { useEffect, useState } from "react";
import type { CardDetail, TickMark } from "@hive/shared";
import { api } from "../api/client";
import { failLine, hasFailLine, outcomeSection, type VerifyBullet } from "./outcome";
import { Markdown } from "./ui/Markdown";
import styles from "./TestGuide.module.css";

interface Props {
  detail: CardDetail;
  /** The Outcome split once for this spec text (`outcomeParts`). */
  parts: { get: string | null; verify: VerifyBullet[] };
  /** The feedback box's words, to tell which failed bullets are still in it. */
  text: string;
  /** Appends a failed bullet's line to the box (unless it's there) and focuses it. */
  addLine: (line: string) => void;
  /** Removes a failed bullet's line from the box, if it's as it was added. */
  removeLine: (line: string) => void;
  /** Puts the cursor at the end of the box. */
  focusEnd: () => void;
  /** Your Send back words are being read: nothing is ticked meanwhile. */
  reading: boolean;
  /** Loads the card again, after a tick that didn't go through. */
  onReload: () => void;
}

/** "None ticked yet", or "2 passed · 1 failed · 1 to go", leaving out a part that is zero. */
function countText(verify: VerifyBullet[], ticks: Record<string, TickMark>): string {
  let pass = 0;
  let fail = 0;
  for (const b of verify) {
    if (ticks[b.key] === "pass") pass++;
    if (ticks[b.key] === "fail") fail++;
  }
  if (pass === 0 && fail === 0) return "None ticked yet";
  const left = verify.length - pass - fail;
  return [pass ? `${pass} passed` : "", fail ? `${fail} failed` : "", left ? `${left} to go` : ""]
    .filter((part) => part !== "")
    .join(" · ");
}

/**
 * Try it's live test guide (docs/specs/2026-11-30-try-it-for-work-that-isn-t-a-web-app.md, The test guide and its
 * ticks): What you get as text and the How to verify bullets as a list you tick Pass or Fail. A Fail writes its line
 * into the feedback box. Ticks show at once and go out through the API. A spec with no bullets shows its Outcome as
 * text, as the look-back's guide does.
 */
export function LiveTestGuide({ detail, parts, text, addLine, removeLine, focusEnd, reading, onReload }: Props) {
  const [ticks, setTicks] = useState<Record<string, TickMark>>(detail.ticks);
  const [error, setError] = useState<string | null>(null);
  // Another tab's ticks, or the card loaded again.
  useEffect(() => setTicks(detail.ticks), [detail.ticks]);

  if (parts.verify.length === 0) {
    const outcome = outcomeSection(detail.spec?.text ?? null);
    return (
      <div className={styles.section}>
        <h3 className={styles.heading}>Test guide</h3>
        {outcome ? <Markdown>{outcome}</Markdown> : <p className={styles.muted}>The spec has no Outcome section.</p>}
      </div>
    );
  }

  async function press(bullet: VerifyBullet, n: number, kind: TickMark) {
    const was = ticks[bullet.key] ?? null;
    const mark: TickMark | null = was === kind ? null : kind;
    const line = failLine(n, bullet.lead);
    setError(null);
    setTicks((current) => {
      const next = { ...current };
      if (mark === null) delete next[bullet.key];
      else next[bullet.key] = mark;
      return next;
    });
    if (was === "fail") removeLine(line);
    if (mark === "fail") addLine(line);
    try {
      await api.setTick(detail.id, { bullet: bullet.key, mark });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setTicks(detail.ticks);
      onReload();
    }
  }

  return (
    <div className={styles.section}>
      <h3 className={styles.heading}>Test guide</h3>
      {parts.get ? (
        <>
          <p className={styles.subHeading}>What you get</p>
          <Markdown>{parts.get}</Markdown>
        </>
      ) : null}
      <div className={styles.verifyHead}>
        <p className={styles.subHeading}>How to verify</p>
        <span className={styles.count}>{countText(parts.verify, ticks)}</span>
      </div>
      <ol className={styles.list}>
        {parts.verify.map((bullet, index) => {
          const n = index + 1;
          const mark = ticks[bullet.key] ?? null;
          const line = failLine(n, bullet.lead);
          return (
            <li key={bullet.key} className={styles.item}>
              <span className={styles.ticks} role="group" aria-label={`Check ${n}`}>
                <button
                  type="button"
                  className={styles.tick}
                  data-kind="pass"
                  aria-pressed={mark === "pass"}
                  disabled={reading}
                  onClick={() => void press(bullet, n, "pass")}
                >
                  ✓ Pass
                </button>
                <button
                  type="button"
                  className={styles.tick}
                  data-kind="fail"
                  aria-pressed={mark === "fail"}
                  disabled={reading}
                  onClick={() => void press(bullet, n, "fail")}
                >
                  ✗ Fail
                </button>
              </span>
              <div className={styles.text}>
                <Markdown>{bullet.markdown}</Markdown>
                {mark === "fail" ? (
                  hasFailLine(text, line) ? (
                    <span className={styles.note}>In your feedback</span>
                  ) : (
                    <span className={styles.note}>
                      Not in your feedback.{" "}
                      <button
                        type="button"
                        className={styles.again}
                        disabled={reading}
                        onClick={() => {
                          addLine(line);
                          focusEnd();
                        }}
                      >
                        Add it again
                      </button>
                    </span>
                  )
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
