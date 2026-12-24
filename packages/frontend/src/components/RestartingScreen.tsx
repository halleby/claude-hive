import { useEffect, useRef, useState } from "react";
import { shortSha, type RestartingScreen } from "@hive/shared";
import { HiveMark } from "./HiveMark";
import { clock } from "./restartWords";
import styles from "./RestartingScreen.module.css";

/** What the screen says it's doing: "Updating to e5b07d4, with 3 new commits." */
function doing(screen: RestartingScreen): string {
  const to = shortSha(screen.toCommit);
  const base =
    screen.count > 0
      ? `Updating to ${to}, with ${screen.count} new ${screen.count === 1 ? "commit" : "commits"}`
      : `Restarting on ${to}`;
  return `${base}${screen.install ? ", and installing dependencies first" : ""}.`;
}

/**
 * The page dims behind a box while the hive restarts. It counts up from when it showed, and after the limit the helper's
 * own limits add up to, it says the hive hasn't come back, with the log and the commands that start it by hand. A phone gets neither: it says to
 * start the hive on the computer.
 */
export function RestartingOverlay({ screen }: { screen: RestartingScreen }) {
  const since = useRef(Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = now - since.current;
  const late = elapsed >= screen.limitMs;

  return (
    <div className={styles.scrim}>
      <div className={styles.box} role="alertdialog" aria-modal="true" aria-labelledby="restarting-title">
        <div className={styles.head}>
          <span className={styles.mark}>
            <HiveMark />
          </span>
          <h2 id="restarting-title" className={styles.title}>
            Restarting the hive
          </h2>
        </div>
        <p className={styles.line}>{doing(screen)}</p>
        {late ? (
          <div role="alert" className={styles.late}>
            <p className={styles.lateTitle}>The hive hasn't come back.</p>
            {screen.logPath === null ? (
              <p className={styles.line}>Start it on your computer. This page reloads by itself once it runs.</p>
            ) : (
              <>
                <p className={styles.line}>
                  The restart's log is <code className={styles.code}>{screen.logPath}</code>. To start the hive by hand, run these
                  in its folder:
                </p>
                <pre className={styles.commands}>{screen.commands.join("\n")}</pre>
              </>
            )}
          </div>
        ) : (
          <p className={styles.line}>This page reloads by itself when the hive is back.</p>
        )}
        <p className={styles.clock} aria-label="Time since the restart began">
          {clock(elapsed)}
        </p>
      </div>
    </div>
  );
}
