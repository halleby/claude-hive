import { useState } from "react";
import { helperStepWords, shortSha, type LastRestart } from "@hive/shared";
import { ago } from "./ago";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import styles from "./RestartLine.module.css";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The cut-off turns, counted apart: "1 turn cut off has resumed. 1 waits for you." Empty when both are 0. */
function cutOffWords(last: LastRestart): string {
  const { resumed, waitsForYou } = last;
  if (resumed > 0 && waitsForYou > 0) {
    return `${resumed} ${plural(resumed, "turn cut off has resumed", "turns cut off have resumed")}. ${waitsForYou} ${plural(waitsForYou, "waits", "wait")} for you.`;
  }
  if (resumed > 0) return `${resumed} ${plural(resumed, "turn cut off has resumed", "turns cut off have resumed")}.`;
  if (waitsForYou > 0) return `${waitsForYou} ${plural(waitsForYou, "turn cut off waits", "turns cut off wait")} for you.`;
  return "";
}

/**
 * Home's line about the last restart (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page): above
 * the list until Close. It's no Home entry: it isn't counted and sends no notification. A phone gets no
 * output of a rollback, so there it says where to read it.
 */
export function RestartLine() {
  const { info, closeLast, busy } = useRestart();
  const { remote } = useRemote();
  const [list, setList] = useState(false);
  const [output, setOutput] = useState(false);
  const last = info?.lastRestart;
  if (!last) return null;

  const rolledBack = last.kind === "rolled-back";
  const tail = [cutOffWords(last), last.heldStarted > 0 ? "The held turns have started." : ""].filter(Boolean).join(" ");
  const now = Date.now();

  return (
    <section className={styles.line} data-tone={rolledBack ? "stopped" : undefined} aria-label="The last restart">
      <div className={styles.text}>
        {rolledBack ? <Icon name="badges.stopped" className={styles.icon} /> : null}
        <p className={styles.words}>
          {rolledBack && last.down ? (
            <>
              <strong>The update didn't start,</strong> and {shortSha(last.from)} didn't start again either, so the hive
              was started by hand. {helperStepWords(last.failedStep)}
            </>
          ) : rolledBack ? (
            <>
              <strong>The update didn't start,</strong> so the hive went back to {shortSha(last.from)} and started that again.{" "}
              {helperStepWords(last.failedStep)}
            </>
          ) : last.kind === "updated" ? (
            <>
              <strong>Updated.</strong> The hive restarted on {last.version}, with {last.count} new{" "}
              {last.count === 1 ? "commit" : "commits"}.
            </>
          ) : (
            <>
              <strong>Restarted</strong> on {last.version}.
            </>
          )}{" "}
          {tail}
          {rolledBack && remote ? " The restart's log is on your computer." : null}
        </p>
        <div className={styles.buttons}>
          {!rolledBack && last.newCommits.length > 0 ? (
            <Button compact aria-expanded={list} onClick={() => setList(!list)}>
              What's new
            </Button>
          ) : null}
          {rolledBack && !remote ? (
            <Button compact aria-expanded={output} onClick={() => setOutput(!output)}>
              Show the output
            </Button>
          ) : null}
          <Button compact disabled={busy} onClick={() => void closeLast()}>
            Close
          </Button>
        </div>
      </div>
      {list && !rolledBack ? (
        <ul className={styles.commits}>
          {last.newCommits.map((c) => (
            <li key={c.sha} className={styles.commit}>
              <span className={styles.sha}>{shortSha(c.sha)}</span>
              <span>{c.subject}</span>
              <span className={styles.age}>{ago(c.at, now)}</span>
            </li>
          ))}
          {last.count > last.newCommits.length ? <li className={styles.age}>and {last.count - last.newCommits.length} more</li> : null}
        </ul>
      ) : null}
      {rolledBack && output ? (
        <>
          <pre className={styles.output}>{last.output.length > 0 ? last.output.join("\n") : "No output."}</pre>
          {last.log ? (
            <p className={styles.log}>
              The log is <code className={styles.code}>{last.log}</code>.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
