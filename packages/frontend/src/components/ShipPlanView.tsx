import { ordinal, type ShipPlan } from "@hive/shared";
import { Chip } from "./ui/Chip";
import styles from "./ShipPlanView.module.css";

/**
 * What Land on main will do: its steps, what blocks it, and the uncommitted files a discard throws away. `keepsWorktree`:
 * a step outside the repo is still owed, so the worktree stays at the landed commit
 * (docs/specs/2026-12-09-a-card-is-done-when-its-result-reaches-y.md, Ship keeps what is still owed).
 */
export function ShipPlanView({ plan, keepsWorktree = false }: { plan: ShipPlan; keepsWorktree?: boolean }) {
  return (
    <div className={styles.plan}>
      <h3>Land on main will:</h3>
      <ol className={styles.steps}>
        <li>
          Squash the card onto <Chip mono>{plan.base}</Chip> as one commit, written in the repo&apos;s style.
        </li>
        <li>
          {plan.tests ? (
            <>
              Run the tests (<Chip mono>{plan.tests}</Chip>).
            </>
          ) : (
            <span className={styles.warning}>No tests will run: {plan.noTestsReason}</span>
          )}
        </li>
        <li>{plan.base === "main" ? "Move your local main to it." : "Push it to origin/main."}</li>
        <li>Bring your checkout&apos;s main up to date, if that&apos;s safe.</li>
        <li>
          {keepsWorktree
            ? "Remove the card's branch, and keep its worktree at the landed commit until the step is done."
            : "Remove the card's worktree and branch."}
        </li>
      </ol>
      <PlanBlocks plan={plan} />
    </div>
  );
}

/**
 * Only what is unusual about this landing: no tests to run, and what blocks or delays it. Home's question before Land on
 * main shows this without the steps, which are the same every time
 * (docs/changelog/2026-12-11-short-question-before-landing.md). `leaveOutNoTests`: the question above already says it.
 */
export function ShipPlanWarnings({ plan, leaveOutNoTests = false }: { plan: ShipPlan; leaveOutNoTests?: boolean }) {
  return (
    <>
      {plan.tests || leaveOutNoTests ? null : <p className={styles.warning}>No tests will run: {plan.noTestsReason}</p>}
      <PlanBlocks plan={plan} />
    </>
  );
}

function PlanBlocks({ plan }: { plan: ShipPlan }) {
  const instructions = plan.instructions ?? [];
  return (
    <>
      {instructions.length > 0 ? (
        <div className={styles.warning}>
          This card changes what later sessions follow. Read these first:
          <ul className={styles.lines}>
            {instructions.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {plan.unpushed > 0 ? (
        <p className={styles.warning}>
          Your local main has {plan.unpushed} commits that aren&apos;t on origin. Push them first.
        </p>
      ) : null}
      {plan.checkoutBlocks ? (
        <p className={styles.warning}>
          Your checkout has main checked out with uncommitted changes. Commit or stash them first.
        </p>
      ) : null}
      {plan.wouldQueue != null ? (
        <p className={styles.warning}>
          Another card of this project is landing: this card will join the queue, {ordinal(plan.wouldQueue)} in line.
        </p>
      ) : null}
      {plan.uncommitted.length > 0 ? (
        <div className={styles.warning}>
          Uncommitted work in the card&apos;s worktree won&apos;t land:
          <ul className={styles.lines}>
            {plan.uncommitted.map((line, i) => (
              <li key={`${i}:${line}`}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
