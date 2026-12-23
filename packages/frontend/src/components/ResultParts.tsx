// The result and its steps outside the repo, drawn the same in Try it, Ship, Done and Home's open entry
// (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md). The destination's icon comes from its shape.
import { goesToShape, type CardResultView, type ResultOutput, type ResultStepView } from "@hive/shared";
import { resultHref } from "../api/client";
import type { IconName } from "../icons/icons";
import { Badge, type BadgeTone } from "./ui/Badge";
import { Icon } from "./ui/Icon";
import { Markdown } from "./ui/Markdown";
import styles from "./ResultParts.module.css";

const SHAPE_ICON: Record<ReturnType<typeof goesToShape>, IconName> = {
  link: "badges.waits-for",
  path: "navigation.folder",
  words: "navigation.chat",
};

/** What the result says and where it goes: the destination takes one icon before it, chosen by its shape. */
export function ResultWhat({ what, goesTo }: { what: string; goesTo: string }) {
  const shape = goesToShape(goesTo);
  return (
    <dl className={styles.facts}>
      <dt>What</dt>
      <dd>{what}</dd>
      <dt>Goes to</dt>
      <dd className={styles.goesTo} data-shape={shape}>
        <Icon name={SHAPE_ICON[shape]} size="md" />
        <span>{goesTo}</span>
      </dd>
    </dl>
  );
}

/** A byte count in words. */
function sizeText(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} kB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** One prepared output: an .html file opens in a new tab, a .md file renders inline, any other shows its path and size. */
export function ResultOutputView({ cardId, output }: { cardId: string; output: ResultOutput }) {
  const html = /\.html?$/i.test(output.path);
  if (output.markdown !== null && /\.md$/i.test(output.path)) {
    return (
      <section className={styles.output} aria-label={output.path}>
        <p className={styles.path}>{output.path}</p>
        <Markdown>{output.markdown}</Markdown>
      </section>
    );
  }
  return (
    <p className={styles.output}>
      {html && output.size !== null ? (
        <a href={resultHref(cardId, output.path)} target="_blank" rel="noopener">
          Open the draft ↗
        </a>
      ) : null}{" "}
      <span className={styles.path}>
        {output.path}
        {output.size === null ? " · not found" : ` · ${sizeText(output.size)}`}
      </span>
    </p>
  );
}

/** A step's pill: what it waits for, runs or found. */
export function stepPill(step: ResultStepView): { tone: BadgeTone; label: string } {
  const state = step.run?.state ?? null;
  switch (state) {
    case "running":
      return { tone: "working", label: "Running" };
    case "reading":
      return { tone: "working", label: "Reading back" };
    case "done":
      return { tone: "done", label: "Done" };
    case "failed":
      // A run with no `ran` failed before its read-back: the step was stopped, blocked or failed, and never happened
      // (spec keeper, 2026-12-09). The error line words it the same way.
      return step.run?.ran ? { tone: "stopped", label: "Read-back failed" } : { tone: "stopped", label: "Didn't run" };
    case "ran":
      return { tone: "neutral", label: "Ran in Build" };
    default:
      if (step.when === "after") return { tone: "neutral", label: "Runs after the landing" };
      if (step.when === "build") return { tone: "neutral", label: "Runs in Build" };
      return { tone: "needs-you", label: "Waits for your yes" };
  }
}

/** A run's time as local YYYY-MM-DD HH:MM. */
export function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function LinkText({ link }: { link: string }) {
  return /^https?:\/\//i.test(link) ? (
    <a href={link} target="_blank" rel="noreferrer">
      {link}
    </a>
  ) : (
    <span>{link}</span>
  );
}

/** Steps outside the repo, each with its pill, what was found and the link. */
export function ResultSteps({ steps }: { steps: ResultStepView[] }) {
  if (steps.length === 0) return null;
  return (
    <section className={styles.steps} aria-label="Steps outside the repo">
      <h3 className={styles.heading}>Steps outside the repo</h3>
      <ul className={styles.list}>
        {steps.map((step) => {
          const pill = stepPill(step);
          const run = step.run;
          return (
            <li key={step.key} className={styles.step}>
              <span className={styles.stepName}>{step.name}</span>
              <Badge tone={pill.tone} size="sm">
                {pill.label}
              </Badge>
              {run?.state === "ran" && !step.owed ? <p className={styles.note}>Not read back: Check is left out.</p> : null}
              {run?.state === "failed" && run.reason ? <p className={styles.failed}>{run.reason}</p> : null}
              {run?.state === "done" && run.found.length > 0 ? (
                <ul className={styles.found}>
                  {run.found.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {run?.link && (run.state === "done" || run.state === "ran") ? (
                <p className={styles.link}>
                  <LinkText link={run.link} />
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Try it's "The result": what, where it goes, the prepared outputs, then the steps. */
export function ResultView({ cardId, result }: { cardId: string; result: CardResultView }) {
  return (
    <div className={styles.result}>
      <ResultWhat what={result.what} goesTo={result.goesTo} />
      {result.outputs.map((output) => (
        <ResultOutputView key={output.path} cardId={cardId} output={output} />
      ))}
      <ResultSteps steps={result.steps} />
    </div>
  );
}

/** Done's side column: each step's link, and when and by whom it was read back or marked. */
export function ResultDone({ result }: { result: CardResultView }) {
  if (result.steps.length === 0) return null;
  return (
    <section className={styles.steps} aria-label="The result">
      <h3 className={styles.heading}>The result</h3>
      <ul className={styles.list}>
        {result.steps.map((step) => {
          const run = step.run;
          const by =
            run?.readBy === "you"
              ? "Marked done by you"
              : run?.readBy
                ? `Read back by the ${run.readBy}`
                : run?.state === "ran"
                  ? "Ran in Build"
                  : "Not done";
          return (
            <li key={step.key} className={styles.step}>
              <span className={styles.stepName}>{step.name}</span>
              {run?.link ? (
                <p className={styles.link}>
                  <LinkText link={run.link} />
                </p>
              ) : null}
              <p className={styles.note}>
                {by}
                {run?.at && run.state ? ` · ${whenText(run.at)}` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
