import { useState } from "react";
import {
  leavesOutLine, routeSkip, SKIP_LANES, SKIP_LANE_NAME, type CardRoute, type SkipLane,
} from "@hive/shared";
import { api } from "../api/client";
import { Button } from "./ui/Button";
import { Switch } from "./ui/Switch";
import styles from "./RouteSwitches.module.css";

/** The new skip list with `lane` added or taken out, in board order. */
function withLane(skip: SkipLane[], lane: SkipLane, leaveOut: boolean): SkipLane[] {
  return SKIP_LANES.filter((l) => (l === lane ? leaveOut : skip.includes(l)));
}

/** One PATCH of the card's route, with its waiting and refusal; `change` runs the call and reloads the card after it. */
function useRouteChange(cardId: string, onChanged?: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function change(skip: SkipLane[]) {
    setBusy(true);
    setError(null);
    try {
      await api.setRoute(cardId, skip);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the route.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, change };
}

/**
 * In Refine: a switch each for Plan, Check and Try it, on while the card takes the lane. The product owner's
 * recommendation to leave one out shows under its switch with its reason
 * (docs/specs/2026-12-03-size-each-card-and-recommend-its-route.md, Lanes a route leaves out).
 */
export function RouteSwitches({
  cardId,
  route,
  onChanged,
}: {
  cardId: string;
  route: CardRoute | null | undefined;
  onChanged?: () => void;
}) {
  const { busy, error, change } = useRouteChange(cardId, onChanged);
  if (!route) return null;
  const skip = routeSkip(route);
  const recommended = route.recommended ?? [];
  return (
    <section className={styles.switches} aria-label="Lanes the card takes">
      <h3 className={styles.heading}>Lanes the card takes</h3>
      {SKIP_LANES.map((lane) => {
        const advice = recommended.find((r) => r.lane === lane);
        return (
          <Switch
            key={lane}
            label={SKIP_LANE_NAME[lane]}
            description={
              advice ? (
                <>
                  <strong>Leave out (Recommended)</strong> {advice.reason}
                </>
              ) : undefined
            }
            checked={!skip.includes(lane)}
            disabled={busy}
            onChange={(takes) => void change(withLane(skip, lane, !takes))}
          />
        );
      })}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/**
 * In Spec before the first sign-off: what the route leaves out, with Put back for each left-out lane. A lane can be put
 * back here and never left out. Null once the card has been signed off, or when nothing is left out.
 */
export function PutBackLine({
  cardId,
  route,
  signedOffBefore,
  onChanged,
}: {
  cardId: string;
  route: CardRoute | null | undefined;
  signedOffBefore: boolean | undefined;
  onChanged?: () => void;
}) {
  const { busy, error, change } = useRouteChange(cardId, onChanged);
  const skip = routeSkip(route);
  const line = leavesOutLine(skip);
  if (!line || signedOffBefore) return null;
  return (
    <div className={styles.putBack}>
      <p className={styles.text}>{line}</p>
      {SKIP_LANES.filter((lane) => skip.includes(lane)).map((lane) => (
        <Button key={lane} compact disabled={busy} onClick={() => void change(withLane(skip, lane, false))}>
          Put back {SKIP_LANE_NAME[lane]}
        </Button>
      ))}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
