import { howToVerify, routeSkip, type CardDetail, type Landed, type ShipPlan } from "@hive/shared";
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
  detail?: Pick<CardDetail, "lane" | "route" | "spec" | "check">;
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

/**
 * Ship's panel, under the lane bar: what Land on main will do. Its buttons are in the lane bar, whose reason line says
 * when the card is queued or landing (docs/specs/2026-11-30-one-rule-for-the-card-page-s-two-columns.md, Ship).
 */
export function ShipPanel({ plan, error, detail }: Props) {
  return (
    <Panel title="Ship">
      <div className={styles.section}>
        {detail && showsTryItSkipped(detail) ? <TryItSkipped detail={detail} /> : null}
        {plan ? <ShipPlanView plan={plan} /> : error ? null : <p className={styles.muted}>Reading what landing will do…</p>}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}

export function DonePanel({ landed }: { landed: Landed | null }) {
  return (
    <Panel title="Done">
      {landed ? (
        <div className={styles.section}>
          <p>
            Landed on main as <Chip mono>{landed.commit.slice(0, 7)}</Chip> {landed.subject}
          </p>
          <p>{landed.remote ? "Pushed to origin/main" : "Moved your local main"}</p>
          <p>
            {landed.checkout === "updated"
              ? "Your checkout's main: up to date"
              : `Your checkout's main: ${landed.checkout}`}
          </p>
        </div>
      ) : (
        <p className={styles.muted}>No landing was recorded for this card.</p>
      )}
    </Panel>
  );
}
