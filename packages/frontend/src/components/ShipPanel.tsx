import { goesToShape, howToVerify, routeSkip, type CardDetail, type CardResultView, type Landed, type ShipPlan } from "@hive/shared";
import { ResultDone } from "./ResultParts";
import { Icon } from "./ui/Icon";
import { Chip } from "./ui/Chip";
import { Panel } from "./ui/Panel";
import { Markdown } from "./ui/Markdown";
import { SmallBugList } from "./CheckView";
import { ShipPlanView } from "./ShipPlanView";
import { testGuide } from "./verifyGuide";
import styles from "./ShipPanel.module.css";

interface Props {
  /** What Land on main would do now, from `useShipPlan`; null until it's read. */
  plan: ShipPlan | null;
  /** Why it couldn't be read. */
  error: string | null;
  /** The card, for the Try it skipped section; without it the panel is only the plan. */
  detail?: Pick<CardDetail, "lane" | "route" | "spec" | "check"> & Partial<Pick<CardDetail, "result" | "onMain">>;
}

/** Whether Ship's panel shows Try it skipped: the card is in Ship and its route leaves Try it out. */
export function showsTryItSkipped(detail: Pick<CardDetail, "lane" | "route"> | undefined): boolean {
  return detail?.lane === "ship" && routeSkip(detail.route).includes("tryit");
}

/**
 * Try it skipped (docs/specs/2026-12-05-bring-in-martin-s-check-tester-test-data.md, Ship: Try it skipped): why the
 * route leaves Try it out, the bullets the tester passed and the ones nobody tried, and Check's small bugs, which no
 * later trip to Build carries.
 */
function TryItSkipped({ detail }: { detail: Pick<CardDetail, "route" | "spec" | "check"> }) {
  const reason =
    detail.route?.recommended?.find((entry) => entry.lane === "tryit")?.reason ?? "You left Try it out in Refine.";
  const guide = testGuide(howToVerify(detail.spec?.text ?? null), detail.check ?? null);
  const notTriedWhy = !detail.check ? "Check is left out too, so no tester ran." : guide.why;
  const smallBugs = detail.check?.smallBugs ?? [];
  return (
    <section className={styles.skipped} aria-label="Try it skipped">
      <h3 className={styles.heading}>Try it skipped</h3>
      <p>{reason}</p>
      {guide.passed.length > 0 ? (
        <>
          <h4 className={styles.subheading}>
            The tester passed {guide.passed.length}, in Check round {guide.round}
          </h4>
          <ul className={styles.bullets}>
            {guide.passed.map((entry) => (
              <li key={entry.bullet.key}>
                <Markdown>{entry.bullet.markdown}</Markdown>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {guide.covered.length > 0 ? (
        <>
          <h4 className={styles.subheading}>
            Tests check {guide.covered.length}, read in Check round {guide.check}
          </h4>
          <ul className={styles.bullets}>
            {guide.covered.map((entry) => (
              <li key={entry.bullet.key}>
                <Markdown>{entry.bullet.markdown}</Markdown>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {guide.yours.length > 0 ? (
        <>
          <h4 className={styles.subheading}>Not tried</h4>
          {notTriedWhy ? <p className={styles.muted}>{notTriedWhy}</p> : null}
          <ul className={styles.bullets}>
            {guide.yours.map((entry) => (
              <li key={entry.bullet.key}>
                <Markdown>{entry.bullet.markdown}</Markdown>
                {entry.reason ? <p className={styles.muted}>{entry.reason}</p> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {smallBugs.length > 0 ? (
        <>
          <h4 className={styles.subheading}>Small bugs from Check</h4>
          <SmallBugList bugs={smallBugs} />
          <p className={styles.muted}>Back to Try it, then Send back, can ask for any of them.</p>
        </>
      ) : null}
      <p>Back to Try it opens it with the app, the test data and Send back.</p>
    </section>
  );
}

/** The steps outside the repo that are still owed, in the spec's order. */
export function owedOf(result: CardResultView | null | undefined) {
  return (result?.steps ?? []).filter((step) => step.owed);
}

/**
 * Still owed, first in Ship, in the needs-you tint and never a lamp: each owed step with its prepared path and where the
 * result goes (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship keeps what is still owed).
 */
function StillOwed({ result }: { result: CardResultView }) {
  const owed = owedOf(result);
  if (owed.length === 0) return null;
  return (
    <section className={styles.owed} aria-label="Still owed">
      <h3 className={styles.owedHeading}>
        <Icon name="badges.needs-you" size="md" /> Still owed
      </h3>
      <ul className={styles.owedList}>
        {owed.map((step) => {
          const prepared = step.run?.prepared ?? result.outputs.find((o) => o.step === step.key)?.path ?? null;
          return (
            <li key={step.key}>
              <strong>{step.name}</strong>
              {step.when === "after" ? <span> · Runs after the landing</span> : null}
              {prepared ? (
                <p className={styles.owedLine}>
                  Prepared: <code>{prepared}</code>
                </p>
              ) : null}
              <p className={styles.owedLine} data-shape={goesToShape(result.goesTo)}>
                Goes to: {result.goesTo}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What Ship's panel says while the landing's plan is read: the words Land on main's greyed reason has too. */
export const READING_THE_LANDING = "Reading what landing will do…";

/**
 * Ship's panel, under the lane bar: what Land on main will do. Its buttons are in the lane bar, whose reason line says
 * when the card is queued or landing (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md, Ship).
 */
export function ShipPanel({ plan, error, detail }: Props) {
  const owed = owedOf(detail?.result);
  // A landed card that still owes a step has no landing to plan: its commit is on main.
  const landed = detail?.onMain === true;
  return (
    <Panel title="Ship" data-focus="" data-names-lane="">
      <div className={styles.section}>
        {detail?.result && owed.length > 0 ? <StillOwed result={detail.result} /> : null}
        {detail && showsTryItSkipped(detail) ? <TryItSkipped detail={detail} /> : null}
        {landed ? null : plan ? <ShipPlanView plan={plan} keepsWorktree={owed.length > 0} /> : error ? null : <p className={styles.muted}>{READING_THE_LANDING}</p>}
        {!landed && owed.length > 0 ? (
          <p>Keep the card in Ship, on Home, until “{owed[0]!.name}” is done.</p>
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

export function DonePanel({ landed, result }: { landed: Landed | null; result?: CardResultView | null }) {
  return (
    <Panel title="Done">
      {landed ? (
        <div className={styles.section}>
          <p>
            Landed on main as <Chip mono>{landed.commit.slice(0, 7)}</Chip>
          </p>
          <p>{landed.subject}</p>
          <p>{landed.remote ? "Pushed to origin/main" : "Moved your local main"}</p>
          <p>
            {landed.checkout === "updated"
              ? "Your checkout's main: up to date"
              : `Your checkout's main: ${landed.checkout}`}
          </p>
          {result ? <ResultDone result={result} /> : null}
        </div>
      ) : (
        <p className={styles.muted}>No landing was recorded for this card.</p>
      )}
    </Panel>
  );
}
