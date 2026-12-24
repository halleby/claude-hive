import { useEffect, useRef, useState } from "react";
import { LANES, RESTART_STEPS, shortSha } from "@hive/shared";
import type { IconName } from "../icons/icons";
import type { RestartCommit, RestartInfo, RestartRunning, RestartStep } from "@hive/shared";
import { ago } from "./ago";
import { usePhoneWidth } from "./phone";
import { ConfirmRow } from "./ConfirmRow";
import { useRemote } from "./remote";
import { useRestart } from "./restart";
import { STEP_LABEL, clock, nowQuestion, restartNowLine, startQuestion } from "./restartWords";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import styles from "./RestartPanel.module.css";

/** Now in ms, ticking each second while `active`. */
function useClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const STEP_ICON: Partial<Record<RestartStep["state"], IconName>> = {
  done: "badges.step-done",
  running: "badges.working",
  failed: "badges.stopped",
};

function Commits({ commits, count }: { commits: RestartCommit[]; count: number }) {
  const now = Date.now();
  return (
    <ul className={styles.commits}>
      {commits.map((c) => (
        <li key={c.sha} className={styles.commit}>
          <span className={styles.sha}>{shortSha(c.sha)}</span>
          <span className={styles.subject}>{c.subject}</span>
          <span className={styles.age}>{ago(c.at, now)}</span>
        </li>
      ))}
      {count > commits.length ? <li className={styles.more}>and {count - commits.length} more</li> : null}
    </ul>
  );
}

function RunningNow({ info, now }: { info: RestartInfo; now: number }) {
  const { runningNow, landing } = info;
  const heading = info.phase === "idle" ? "Running now: restarting waits for these" : "Running now";
  return (
    <section className={styles.section}>
      <h3 className={styles.heading}>{heading}</h3>
      {runningNow.length === 0 && !landing ? <p className={styles.muted}>Nothing is running.</p> : null}
      <ul className={styles.rows}>
        {runningNow.map((r) => (
          <RunningRow key={`${r.kind}-${r.id}`} r={r} now={now} />
        ))}
        {landing ? (
          <li className={styles.row}>
            <span className={styles.who}>Landing</span>
            <span className={styles.rowTitle}>{landing.title}</span>
            <span className={styles.muted}>always finishes first</span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function RunningRow({ r, now }: { r: RestartRunning; now: number }) {
  const lane = r.lane ? (LANES.find((l) => l.id === r.lane)?.name ?? r.lane) : null;
  const minutes = r.startedAt ? Math.max(0, Math.floor((now - Date.parse(r.startedAt)) / 60_000)) : null;
  return (
    <li className={styles.row}>
      <span className={styles.who}>{[lane, r.who].filter(Boolean).join(" · ")}</span>
      <span className={styles.rowTitle}>{r.title}</span>
      {minutes !== null ? <span className={styles.muted}>{minutes < 1 ? "just started" : `${minutes} min`}</span> : null}
      {r.asks ? <span className={styles.flag}>Asks you</span> : null}
      {!r.resumes ? <span className={styles.flag}>Won't resume by itself</span> : null}
    </li>
  );
}

function Steps({ info, now }: { info: RestartInfo; now: number }) {
  const steps = RESTART_STEPS.map((id) => info.steps.find((s) => s.id === id)).filter((s): s is RestartStep => !!s);
  return (
    <ol className={styles.steps}>
      {steps.map((s) => {
        const icon = STEP_ICON[s.state];
        const start = s.startedAt ? Date.parse(s.startedAt) : null;
        const end = s.endedAt ? Date.parse(s.endedAt) : null;
        const time = start === null ? null : clock((s.state === "running" || end === null ? now : end) - start);
        return (
          <li key={s.id} className={styles.step} data-state={s.state}>
            <span className={styles.mark} data-state={s.state}>
              {icon ? <Icon name={icon} size="md" /> : <span className={styles.quiet} aria-hidden="true" />}
            </span>
            <span className={styles.stepLabel}>
              {STEP_LABEL[s.id]}
              <span className={styles.visuallyHidden}> ({s.state})</span>
              {s.note ? <span className={styles.note}>{s.note}</span> : null}
            </span>
            {time ? <span className={styles.time}>{time}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The popover under the header (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md, The page): idle, it
 * says what Restart and update does, what's new and what it waits for; while checking or waiting, the six steps with
 * Restart now and Cancel; after a failed check, the failure and its output.
 *
 * On a paired phone (docs/changelog/2026-12-24-restart-and-update-from-a-paired-phone.md) Restart and update and Restart
 * now ask first, and a failed check offers Try again: its output stays on the computer, so only the computer's Close
 * clears it. At phone width the panel is a sheet across the window over a scrim, as ☰ is.
 */
export function RestartPanel() {
  const { info, panelOpen, closePanel, busy, error, start, now: restartNow, cancel, closeFailure } = useRestart();
  const phone = usePhoneWidth();
  const { remote } = useRemote();
  // What a paired phone is asked: the press it opened, until it answers, the phase changes or the panel closes.
  const [asking, setAsking] = useState<"start" | "now" | null>(null);
  const phase = info?.phase;
  useEffect(() => setAsking(null), [phase, panelOpen]);
  const ref = useRef<HTMLDivElement>(null);
  const running = info?.phase === "checking" || info?.phase === "waiting" || info?.phase === "restarting";
  const now = useClock(panelOpen && !!info);

  // A click outside closes it, except on what opens it.
  useEffect(() => {
    if (!panelOpen) return;
    function onDown(event: MouseEvent) {
      const target = event.target as Element | null;
      if (ref.current?.contains(target as Node) || target?.closest?.("[data-restart-opener]")) return;
      closePanel();
    }
    function onKey(event: KeyboardEvent) {
      // While it asks, Escape is the question's Cancel.
      if (event.key === "Escape" && asking === null) closePanel();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [panelOpen, closePanel, asking]);

  if (!panelOpen || !info || !info.on) return null;
  const plain = info.plainRestart || info.origin.count === 0;
  const checking = info.phase === "checking";
  const failed = info.failure !== null && info.phase === "idle";

  const pressStart = () => (remote ? setAsking("start") : void start());
  const pressNow = () => (remote ? setAsking("now") : void restartNow());
  const question =
    asking === null ? null : (
      <ConfirmRow
        key={asking}
        action={
          asking === "now"
            ? { label: "Restart now", confirm: nowQuestion(info.restartNow, checking) }
            : { label: plain ? "Restart" : "Restart and update", confirm: startQuestion(plain) }
        }
        busy={busy}
        takeFocus
        onConfirm={() => void (asking === "now" ? restartNow() : start()).then(() => setAsking(null))}
        onCancel={() => setAsking(null)}
      />
    );

  let body;
  if (failed && info.failure) {
    body = (
      <>
        <p className={styles.failure} role="alert">
          {info.failure.message}
        </p>
        {info.failure.output.length > 0 ? <pre className={styles.output}>{info.failure.output.join("\n")}</pre> : null}
        {remote ? <p className={styles.line}>Read its output on your computer, in this panel.</p> : null}
        {question ?? (
          <div className={styles.actions}>
            {remote ? (
              <Button compact disabled={busy || info.refusal !== null} onClick={pressStart}>
                Try again
              </Button>
            ) : null}
            <Button
              compact
              disabled={busy}
              onClick={() => {
                closePanel();
                if (!remote) void closeFailure();
              }}
            >
              Close
            </Button>
          </div>
        )}
        {remote && info.refusal ? <p className={styles.muted}>{info.refusal}</p> : null}
      </>
    );
  } else if (running) {
    const held = info.held;
    body = (
      <>
        <Steps info={info} now={now} />
        <RunningNow info={info} now={now} />
        <section className={styles.section}>
          <h3 className={styles.heading}>Waiting for the restart · {held.length}</h3>
          {held.length > 0 ? (
            <ul className={styles.rows}>
              {held.map((h) => (
                <li key={`${h.kind}-${h.id}`} className={styles.row}>
                  <span className={styles.who}>{h.who}</span>
                  <span className={styles.rowTitle}>{h.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>No turn is held.</p>
          )}
        </section>
        {question ?? (
          <>
            <div className={styles.actions}>
              <Button
                compact
                disabled={busy || !info.restartNow.enabled || info.nowPressed}
                onClick={pressNow}
              >
                Restart now
              </Button>
              <Button compact disabled={busy} onClick={() => void cancel()}>
                Cancel
              </Button>
            </div>
            {!info.restartNow.enabled && info.restartNow.reason ? <p className={styles.muted}>{info.restartNow.reason}</p> : null}
            <p className={styles.muted}>{restartNowLine(info.restartNow, info.nowPressed, checking)}</p>
            <p className={styles.muted}>Cancel puts main back on {shortSha(info.running.commit)} and starts the held turns.</p>
          </>
        )}
      </>
    );
  } else {
    body = (
      <>
        <p className={styles.line}>
          {plain
            ? "Restart restarts the hive on the commit it runs now, once nothing is running."
            : "Restart and update fetches origin/main, moves main forward, checks it, waits for what's running and restarts the hive on it."}
        </p>
        {info.origin.count > 0 ? (
          <section className={styles.section}>
            <h3 className={styles.heading}>What's new</h3>
            <Commits commits={info.origin.newCommits} count={info.origin.count} />
          </section>
        ) : null}
        <RunningNow info={info} now={now} />
        {question ?? (
          <div className={styles.actions}>
            <Button
              compact
              variant="primary"
              disabled={busy || info.refusal !== null}
              aria-describedby={info.refusal ? "restart-refusal" : undefined}
              onClick={pressStart}
            >
              {plain ? "Restart" : "Restart and update"}
            </Button>
            <Button compact disabled={busy} onClick={closePanel}>
              Close
            </Button>
          </div>
        )}
        {info.refusal ? (
          <p id="restart-refusal" className={styles.refusal} role="alert">
            {info.refusal}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <>
      {phone ? <div className={styles.scrim} data-testid="restart-scrim" onClick={closePanel} /> : null}
      <div
        ref={ref}
        className={styles.panel}
        role="dialog"
        aria-label="Restart and update"
        data-takes-escape
      >
        <h2 className={styles.title}>Restart and update</h2>
        {body}
        {error ? (
          <p className={styles.refusal} role="alert">
            {error}
          </p>
        ) : null}
        <p className={styles.footer}>
          Running {info.running.version}
          {info.origin.commit ? ` · origin/main is at ${shortSha(info.origin.commit)}` : ""}
          {info.lockChanged ? " · package-lock.json changed, so it installs first" : ""}
        </p>
      </div>
    </>
  );
}
