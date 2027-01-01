import { useState, type ReactNode } from "react";
import { ordinal, type CardDetail, type OnceProcess } from "@hive/shared";
import { api } from "../api/client";
import { ResultView } from "./ResultParts";
import { outcomeSection } from "./outcome";
import { TestData } from "./TestData";
import { useRemote } from "./remote";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { FoldPanel, type SummaryPart } from "./ui/FoldPanel";
import { Markdown } from "./ui/Markdown";
import { Panel } from "./ui/Panel";
import { usePhoneWidth } from "./phone";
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

/** A process's output, behind one click. */
function Output({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <details>
      <summary>Output</summary>
      <pre className={styles.output}>{lines.join("\n")}</pre>
    </details>
  );
}

/** Where a running app is: a link, or on a paired phone, which can't reach it, the desktop's own address. */
function AppAddress({ url, running, remote }: { url: string; running: boolean; remote: boolean }) {
  if (!running) return <span className={styles.muted}>{url}</span>;
  if (remote) return <span className={styles.muted}>On your desktop, at {url.replace(/^https?:\/\/|\/$/g, "")}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {url}
    </a>
  );
}

function TheApp({
  detail,
  onError,
}: {
  detail: CardDetail;
  onError: (message: string | null) => void;
}) {
  // Quiet beside what they act on; a phone keeps them as buttons you can see to press.
  const quiet = usePhoneWidth() ? undefined : "ghost";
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
  const { remote } = useRemote();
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
      {apps.length > 0 || hasServers ? (
        <div className={styles.apps}>
          <div className={styles.appList}>
            {apps.map((app, i) => (
              <div key={`${i}:${app.what}`} className={styles.command}>
                <div className={styles.appHead}>
                  {/* One app named "the app" under the heading "The app" would say it twice. */}
                  {apps.length === 1 && app.what.trim().toLowerCase() === "the app" ? null : <span className={styles.what}>{app.what}</span>}
                  <Badge tone={stateTone[app.state]} size="sm">{stateLabel[app.state]}</Badge>
                  {app.url ? <AppAddress url={app.url} running={app.state === "running"} remote={remote} /> : null}
                </div>
                {app.state === "stopped" && app.reason ? (
                  <p className={styles.reason}>{app.reason}</p>
                ) : null}
                {/* Why it stopped is on top; a running app's output is in the Worktree fold. */}
                {app.state === "stopped" ? <Output lines={app.output} /> : null}
              </div>
            ))}
          </div>
          {hasServers && !seeding ? (
            <div className={styles.actions}>
              {canStart ? (
                <Button compact disabled={paused} title={pausedReason} onClick={() => call(api.appStart)}>
                  Start
                </Button>
              ) : null}
              {/* Ghost: the app already runs, so these are for the odd time, and Accept in the bar stays the one lead. */}
              {canStop ? (
                <Button compact variant={quiet} onClick={() => call(api.appStop)}>
                  Stop
                </Button>
              ) : null}
              <Button compact variant={quiet} disabled={paused} title={pausedReason} onClick={() => call(api.appRestart)}>
                Restart
              </Button>
              {paused ? <span className={styles.muted}>{pausedReason}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {setup?.status === "running" ? (
        // While the setup waits its turn in the hive's one setup queue, its place
        // (docs/specs/2026-12-18-worktree-setups-take-turns.md, What you see).
        <p className={styles.muted}>
          {detail.setupPlace !== null ? `Waits its turn · ${ordinal(detail.setupPlace)}` : "Preparing…"}
        </p>
      ) : null}
      {setupDone && !hasServers && !once && !hasResult ? (
        <p>Nothing to run: you try this card yourself.</p>
      ) : null}
      {hasServers && seeding ? <p className={styles.muted}>Starts once the seeder is done.</p> : null}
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
                <Button compact disabled={paused} title={pausedReason} onClick={() => call(api.appOnceRun)}>
                  {once.state === "idle" ? "Run" : "Run again"}
                </Button>
              )}
            </div>
          )}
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
      {!setup || setup.status === "failed" ? (
        <div className={styles.actions}>
          <Button compact disabled={paused} title={paused ? "Resume the card to prepare it" : undefined} onClick={() => call(api.setup)}>
            Prepare it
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

/** What the worktree shares with your checkout: what setup found, and what the tester changed. */
function sharedLines(detail: CardDetail): string[] {
  const setup = detail.setup?.status === "done" ? detail.setup.shared : [];
  const tester = detail.check?.tester?.shared ?? [];
  return [...setup, ...tester.map((item) => `${item.what} · ${item.undone ? "undone" : "still changed"}`)];
}

/**
 * The worktree behind the app, folded to a row after Try it's panel: where it is, the commands, a running app's output,
 * what it shares with your checkout, and Prepare it again. The row says how much is shared, the one part worth knowing
 * before you test.
 */
export function WorktreeFold({ detail }: { detail: CardDetail }) {
  const [error, setError] = useState<string | null>(null);
  const { remote } = useRemote();
  const setup = detail.setup?.status === "done" ? detail.setup : null;
  const shared = sharedLines(detail);
  if (!detail.worktreePath && !setup) return null;
  const summary: SummaryPart[] = [];
  if (shared.length > 0) summary.push([shared.length, shared.length === 1 ? " thing shared with your checkout" : " things shared with your checkout"]);
  if (setup?.test) summary.push(["its tests"]);
  if (detail.worktreePath) summary.push(["its folder"]);

  async function prepare() {
    setError(null);
    try {
      await api.setup(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  return (
    <FoldPanel id="tryit:worktree" title="Worktree" summary={summary}>
      <div className={styles.panel}>
        {shared.length > 0 ? (
          <div className={styles.section} role="note">
            <h3 className={styles.heading}>Shared with your checkout</h3>
            <ul className={styles.shared}>
              {shared.map((item, i) => (
                <li key={`${i}:${item}`}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {detail.worktreePath ? (
          <div className={styles.section}>
            <h3 className={styles.heading}>Folder</h3>
            <p className={styles.mono}>{detail.worktreePath}</p>
          </div>
        ) : null}
        {setup?.start.map((item) => {
          const app = detail.apps.find((one) => one.what === item.what);
          return (
            <div key={`${item.what}:${item.command}`} className={styles.section}>
              <h3 className={styles.heading}>{item.what}</h3>
              <code className={styles.mono}>{item.command}</code>
              {/* No link to an app that is starting or stopped, as in Try it's panel. */}
              {item.url ? <AppAddress url={item.url} running={!app || app.state === "running"} remote={remote} /> : null}
              <Output lines={app && app.state !== "stopped" ? app.output : []} />
            </div>
          );
        })}
        {setup?.test ? (
          <div className={styles.section}>
            <h3 className={styles.heading}>Tests</h3>
            <code className={styles.mono}>{setup.test}</code>
          </div>
        ) : null}
        {setup ? (
          <div className={styles.actions}>
            <Button
              compact
              disabled={detail.paused != null}
              title={detail.paused != null ? "Resume the card to prepare it again" : undefined}
              onClick={() => void prepare()}
            >
              Prepare it again
            </Button>
          </div>
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </FoldPanel>
  );
}

/**
 * Try it's panel, under the lane bar: the app, then the test guide. What's behind the app is in WorktreeFold. Your feedback and the lane's buttons are in the
 * left column's form and the lane bar (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md, Try it).
 */
export function TryItPanel({ detail, guide }: Props) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Panel title="Try it" data-focus="" data-names-lane="">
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
