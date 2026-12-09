import { useState, type ReactNode } from "react";
import type { CardDetail, OnceProcess } from "@hive/shared";
import { api } from "../api/client";
import { ResultView } from "./ResultParts";
import { outcomeSection } from "./outcome";
import { TestData } from "./TestData";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Markdown } from "./ui/Markdown";
import { Panel } from "./ui/Panel";
import styles from "./TryItPanel.module.css";

interface Props {
  detail: CardDetail;
  /** The live test guide, with its ticks; without it, the Outcome as text (the look-back's guide). */
  guide?: ReactNode;
}

const stateLabel = {
  starting: "Starting…",
  running: "Running",
  stopped: "Stopped",
} as const;
const stateTone = {
  starting: "neutral",
  running: "working",
  stopped: "stopped",
} as const;

const onceLabel = {
  idle: "Not run",
  waiting: "Waiting",
  running: "Running",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
} as const;
const onceTone = {
  idle: "neutral",
  waiting: "neutral",
  running: "working",
  done: "done",
  failed: "stopped",
  stopped: "stopped",
} as const;

/** Local HH:MM of an ISO time. */
function clock(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** How long a run took: whole seconds under a minute ("41 s"), else whole minutes ("3 min"). */
function took(startedAt: string | null, endedAt: string | null): string {
  if (!startedAt || !endedAt) return "";
  const seconds = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000));
  if (Number.isNaN(seconds)) return "";
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
}

export const OUT_OF_DATE_LINE = "Another card's command has run since. Run again before you test.";

function onceLine(once: OnceProcess): string {
  if (once.outOfDate) return OUT_OF_DATE_LINE;
  switch (once.state) {
    case "running":
      return `Running since ${clock(once.startedAt)}.`;
    case "done": {
      const t = took(once.startedAt, once.endedAt);
      return `Done at ${clock(once.endedAt)}.${t ? ` It finished in ${t}.` : ""}`;
    }
    case "waiting":
      return "Runs once the servers are up.";
    default:
      return once.reason ?? "";
  }
}

function TheApp({
  detail,
  onError,
}: {
  detail: CardDetail;
  onError: (message: string | null) => void;
}) {
  // The result takes the place of "Nothing to run": it says what this card delivers and where it goes.
  const hasResult = !!detail.result;
  const setup = detail.setup;
  const apps = detail.apps;
  const setupDone = setup?.status === "done";
  const hasServers = setupDone && setup.start.length > 0;
  const setupOnce = setupDone ? (setup.once ?? null) : null;
  const once: OnceProcess | null = setupOnce
    ? (detail.once ?? {
        what: setupOnce.what,
        command: setupOnce.command,
        state: "idle",
        reason: null,
        startedAt: null,
        endedAt: null,
        outOfDate: false,
        output: [],
      })
    : null;
  const testerShared = detail.check?.tester?.shared ?? [];
  const canStart =
    apps.some((a) => a.state === "stopped") || (apps.length === 0 && hasServers);
  const paused = detail.paused != null;
  // The seeder runs before the app starts: Start waits for it (docs/specs/2026-12-03-test-data-for-try-it.md).
  const seeding = detail.seed?.state === "running";
  const pausedReason = paused ? "Resume the card to start its app" : undefined;
  const canStop = apps.some(
    (a) => a.state === "starting" || a.state === "running",
  );

  async function call(action: (id: string) => Promise<unknown>) {
    onError(null);
    try {
      await action(detail.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  return (
    <div className={styles.section}>
      <h3 className={styles.heading}>The app</h3>
      {setup?.status === "running" ? (
        <p className={styles.muted}>Preparing…</p>
      ) : null}
      {setupDone && !hasServers && !once && !hasResult ? (
        <p>Nothing to run: you try this card yourself.</p>
      ) : null}
      {hasServers && seeding ? <p className={styles.muted}>Starts once the seeder is done.</p> : null}
      {hasServers && !seeding ? (
        <div className={styles.actions}>
          {canStart ? (
            <Button compact disabled={paused} title={pausedReason} onClick={() => call(api.appStart)}>
              Start
            </Button>
          ) : null}
          {canStop ? (
            <Button compact onClick={() => call(api.appStop)}>
              Stop
            </Button>
          ) : null}
          <Button compact disabled={paused} title={pausedReason} onClick={() => call(api.appRestart)}>
            Restart
          </Button>
          {paused ? <span className={styles.muted}>{pausedReason}</span> : null}
        </div>
      ) : null}
      {apps.map((app, i) => (
        <div key={`${i}:${app.what}`} className={styles.command}>
          <div className={styles.appHead}>
            <span className={styles.what}>{app.what}</span>
            <Badge tone={stateTone[app.state]} size="sm">{stateLabel[app.state]}</Badge>
          </div>
          {app.url ? (
            app.state === "running" ? (
              <a href={app.url} target="_blank" rel="noreferrer">
                {app.url}
              </a>
            ) : (
              <span className={styles.muted}>{app.url}</span>
            )
          ) : null}
          {app.state === "stopped" && app.reason ? (
            <p className={styles.reason}>{app.reason}</p>
          ) : null}
          {app.output.length > 0 ? (
            <details>
              <summary>Output</summary>
              <pre className={styles.output}>{app.output.join("\n")}</pre>
            </details>
          ) : null}
        </div>
      ))}
      {setupDone && apps.length === 0
        ? setup.start.map((item) => (
            <div
              key={`${item.what}:${item.command}`}
              className={styles.command}
            >
              <span className={styles.what}>{item.what}</span>
              <code className={styles.mono}>{item.command}</code>
              {item.url ? (
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.url}
                </a>
              ) : null}
            </div>
          ))
        : null}
      {once ? (
        <div className={styles.once}>
          <div className={styles.appHead}>
            <span className={styles.what}>{once.what}</span>
            <Badge tone={onceTone[once.state]} size="sm">{onceLabel[once.state]}</Badge>
          </div>
          <code className={styles.mono}>{once.command}</code>
          {onceLine(once) ? (
            <p
              className={styles.onceLine}
              data-tone={
                once.outOfDate || once.state === "failed" || once.state === "stopped" ? "failed" : undefined
              }
            >
              {onceLine(once)}
            </p>
          ) : null}
          {once.output.length > 0 ? (
            <details open={once.state === "failed" || undefined}>
              <summary>Output</summary>
              <pre className={styles.output}>{once.output.join("\n")}</pre>
            </details>
          ) : null}
          {once.state === "waiting" ? null : (
            <div className={styles.actions}>
              {once.state === "running" ? (
                <Button compact onClick={() => call(api.appOnceStop)}>
                  Stop
                </Button>
              ) : (
                <Button compact onClick={() => call(api.appOnceRun)}>
                  {once.state === "idle" ? "Run" : "Run again"}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : null}
      {detail.worktreePath ? (
        <p className={styles.mono}>{detail.worktreePath}</p>
      ) : null}
      {setupDone && setup.test ? (
        <div className={styles.command}>
          <span className={styles.what}>Tests</span>
          <code className={styles.mono}>{setup.test}</code>
        </div>
      ) : null}
      {(setupDone && setup.shared.length > 0) || testerShared.length > 0 ? (
        <div className={styles.warning} role="note">
          Shared with your checkout
          <ul>
            {setupDone ? setup.shared.map((item) => <li key={item}>{item}</li>) : null}
            {testerShared.map((item, index) => (
              <li key={`tester:${index}`}>
                {item.what} · {item.undone ? "undone" : "still changed"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!setup || setup.status === "failed" ? (
        <>
          <p className={styles.muted}>
            This worktree has no local files from your checkout yet, and no
            command to start it on the card&apos;s ports.
          </p>
          {setup?.reason ? (
            <p className={styles.reason}>{setup.reason}</p>
          ) : null}
        </>
      ) : null}
      {setup?.status !== "running" ? (
        <div className={styles.actions}>
          <Button compact onClick={() => call(api.setup)}>
            {setupDone ? "Prepare it again" : "Prepare it"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The test guide: the spec's Outcome section, so you know what to try. `unreadable` is said in its place when there's
 * no spec text to read it from (a look-back at a card whose spec is gone from its worktree).
 */
export function TestGuide({ specText, unreadable }: { specText: string | null; unreadable?: string }) {
  const guide = outcomeSection(specText);
  const missing = specText === null && unreadable ? unreadable : "The spec has no Outcome section.";
  return (
    <div className={styles.section}>
      <h3 className={styles.heading}>Test guide</h3>
      {guide ? <Markdown>{guide}</Markdown> : <p className={styles.muted}>{missing}</p>}
    </div>
  );
}

/**
 * Try it's panel, under the lane bar: the app and the test guide. Your feedback and the lane's buttons are in the
 * left column's form and the lane bar (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md, Try it).
 */
export function TryItPanel({ detail, guide }: Props) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Panel title="Try it">
      <div className={styles.panel}>
        <TheApp detail={detail} onError={setError} />
        {detail.result ? (
          <div className={styles.section}>
            <h3 className={styles.heading}>The result</h3>
            <ResultView cardId={detail.id} result={detail.result} />
          </div>
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <TestData detail={detail} />
        {guide ?? <TestGuide specText={detail.spec?.text ?? null} />}
      </div>
    </Panel>
  );
}
