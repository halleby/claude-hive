import type { ReactNode } from "react";
import { STEP_FLAG, type Brief, type CardRoute } from "@hive/shared";
import styles from "./BriefPanel.module.css";

function Section({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.heading}>{heading}</h3>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <p className={styles.none}>Nothing yet.</p>;
  return (
    <ul className={styles.list}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

const ROUTE_NAME: Record<CardRoute["route"], string> = { mockup: "Mockup", spec: "Skip to Spec" };

/** The product owner's recommended route, in one line at the top (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md). */
function RouteLine({ route }: { route: CardRoute }) {
  return (
    <p className={styles.route}>
      <strong>Recommended: {ROUTE_NAME[route.route]}.</strong> {route.reason}
    </p>
  );
}

/** The route line and the lane switches, after the brief's last section, under a hairline; nothing when neither. */
function RouteEnd({ route, children }: { route?: CardRoute | null; children?: ReactNode }) {
  if (!route && !children) return null;
  return (
    <div className={styles.routeEnd} data-route-end>
      {route ? <RouteLine route={route} /> : null}
      {children}
    </div>
  );
}

/**
 * `children` sits after the route line, at the brief's end: Refine's lane switches. `cardTitle` is the title of the
 * card whose page shows the brief: a brief with those same words as its title doesn't repeat them under the page's own.
 */
export function BriefPanel({
  brief,
  route,
  cardTitle,
  children,
}: {
  brief: Brief | null;
  route?: CardRoute | null;
  cardTitle?: string;
  children?: ReactNode;
}) {
  if (!brief) {
    return (
      <div className={styles.brief}>
        <p className={styles.empty}>The brief appears here once the product owner writes it.</p>
        <RouteEnd route={route}>{children}</RouteEnd>
      </div>
    );
  }
  return (
    <div className={styles.brief}>
      {cardTitle !== undefined && brief.title.trim() === cardTitle.trim() ? null : <h2 className={styles.title}>{brief.title}</h2>}
      <Section heading="Problem">
        <p>{brief.problem}</p>
      </Section>
      <Section heading="Who it's for">
        <p>{brief.whoItsFor}</p>
      </Section>
      <Section heading="What done looks like">
        <List items={brief.whatDoneLooksLike} />
      </Section>
      {brief.result ? (
        <Section heading="The result">
          <p>
            <strong>What:</strong> {brief.result.what}
          </p>
          <p>
            <strong>Goes to:</strong> {brief.result.goesTo}
          </p>
          {brief.result.steps.length > 0 ? (
            <ul className={styles.list}>
              {brief.result.steps.map((step) => (
                <li key={step.name}>
                  {step.name} <span className={styles.stepFlag}>{STEP_FLAG[step.when].slice(0, -1)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.none}>No steps outside the repo.</p>
          )}
        </Section>
      ) : null}
      <Section heading="Out of scope">
        <List items={brief.outOfScope} />
      </Section>
      <Section heading="Open points">
        <List items={brief.openPoints} />
      </Section>
      <RouteEnd route={route}>{children}</RouteEnd>
    </div>
  );
}
