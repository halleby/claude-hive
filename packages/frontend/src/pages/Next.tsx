import { AutoModeSwitch } from "../components/AutoModeSwitch";
import { useNext } from "../components/next";
import { NextList } from "../components/NextList";
import { usePhoneWidth } from "../components/phone";
import { PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { useProjectFilter } from "../components/projectFilterContext";
import { Button } from "../components/ui/Button";
import { clockTime, dayWords } from "../components/usageTime";
import styles from "./Next.module.css";

/**
 * The Next page at `/next` (docs/specs/2026-12-12-next-on-its-own-page.md): when the ideas were ranked, with Rank
 * again; Auto mode's switch, the same one Settings draws; the line that says why the last ranking failed or waits; then
 * Rank and Scan, both filled by one ranking (docs/changelog/2026-12-12-up-next.md,
 * docs/changelog/2026-12-12-next-suggests-missing-work.md). It shows the projects the Projects filter shows, as the
 * Board does, and reads no board of its own. Before the first read answers, only its head stands.
 */
export function Next() {
  const next = useNext();
  const { projects, isShown, filtered } = useProjectFilter();
  const { view, rankError, loadError, pressing } = next;
  const line = view ? (rankError ?? view.line) : null;
  // On the desktop the switch stands in the head, beside the ranking's state, so the first idea stands near the top;
  // a phone's head has no room for it, and keeps it under the head with its words.
  const phone = usePhoneWidth();

  return (
    <PageFrame width="reading">
      <PageHead
        title="Next"
        actions={
          view ? (
            <>
              {phone ? null : (
                <span className={styles.auto}>
                  <AutoModeSwitch next={next} label="Auto mode" brief />
                </span>
              )}
              <span className={styles.state} role="status">
                <RankState rankedAt={view.rankedAt} ranking={view.ranking} />
              </span>
              <Button compact disabled={view.ranking || pressing} onClick={() => void next.rankAgain()}>
                Rank again
              </Button>
            </>
          ) : null
        }
      >
        <PageNote>
          The ideas to start, in order, and the work your repos list that no idea covers yet. One ranking fills both.
        </PageNote>
      </PageHead>
      {view ? (
        <>
          {phone ? <AutoModeSwitch next={next} label="Auto mode" /> : null}
          {line ? (
            <p className={styles.line} role="alert">
              {line}
            </p>
          ) : null}
          <NextList next={next} projects={projects} isShown={isShown} filtered={filtered} />
        </>
      ) : loadError ? (
        <p className={styles.readError} role="alert">
          Couldn&apos;t read Next: {loadError}
        </p>
      ) : null}
    </PageFrame>
  );
}

/** "Ranking…", "Ranked 14:02", "Ranked Sat 6 Dec 14:02" or "Not ranked yet". */
function RankState({ rankedAt, ranking }: { rankedAt: string | null; ranking: boolean }) {
  if (ranking) return <>Ranking…</>;
  if (!rankedAt) return <>Not ranked yet</>;
  // Today's ranking says its clock alone; an older one its day too, so it never reads as today's.
  const day = dayWords(rankedAt, Date.now());
  return (
    <>
      Ranked {day && day !== "today" ? `${day} ` : ""}
      <span className={styles.time}>{clockTime(rankedAt)}</span>
    </>
  );
}
