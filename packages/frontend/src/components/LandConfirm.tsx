import { useCallback, useEffect, useRef, useState } from "react";
import {
  LANE_ACTION_LABEL, landQuestion, type LaneActionState, type OwedStep, type ShipPlan,
} from "@hive/shared";
import { api } from "../api/client";
import { useFocusGivenBack } from "./focusGivenBack";
import { landActions } from "./laneActions";
import { ShipPlanWarnings } from "./ShipPlanView";
import { Button } from "./ui/Button";
import styles from "./LandConfirm.module.css";

interface Props {
  /** `owed`: the step still owed, from the card; one that doesn't run after the landing makes the row ask first. */
  card: { id: string; title: string; owed?: OwedStep | null };
  onClose: () => void;
  onLanded: () => void;
  /** "accept-land" is Try it's Accept & land on main, which accepts the card and lands it. */
  mode?: "land" | "accept-land";
  /**
   * The panel takes focus when it appears, so the Enter that opened it lands nothing: Home's collapsed row opens it from
   * its own button (docs/specs/2026-12-04-collapsed-entries-on-home.md, The main action).
   */
  takeFocus?: boolean;
}

/**
 * For you's confirm row for Land on main: the question, anything unusual about this landing, then Land on main, Prepare
 * again & land after a failed test run, or Discard them and land. In `accept-land` mode it asks before Try it's Accept & land on main, with the same buttons, the
 * first named for it, and Discard them and land accepts too (docs/changelog/2026-12-23-discard-them-and-land-from-try-it.md).
 */
export function LandConfirm({ card, onClose, onLanded, mode = "land", takeFocus = false }: Props) {
  const accepting = mode === "accept-land";
  const panel = useRef<HTMLDivElement>(null);
  // Only when the panel appears: a later change of the prop moves nothing.
  const focusNow = useRef(takeFocus);
  const giveBack = useFocusGivenBack();
  useEffect(() => {
    if (focusNow.current) panel.current?.focus();
  }, []);
  const cancel = useCallback(() => {
    onClose();
    if (focusNow.current) giveBack();
  }, [onClose, giveBack]);
  const [plan, setPlan] = useState<ShipPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const owedName = card.owed && card.owed.when !== "after" ? card.owed.name : null;
  const untested = !!plan?.untested;
  const question = landQuestion(owedName, untested);
  const [landing, setLanding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read again after a refusal: what made the hive refuse, such as uncommitted work, is in the plan as it is now.
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    let live = true;
    api.shipPlan(card.id).then(
      (p) => {
        if (!live) return;
        setPlan(p);
        setPlanError(null);
      },
      (err) => live && setPlanError(err instanceof Error ? err.message : "Could not read what landing will do."),
    );
    return () => {
      live = false;
    };
  }, [card.id, refusals]);

  useEffect(() => {
    if (landing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [landing, cancel]);

  async function land(id: LaneActionState["id"]) {
    const discard = id === "discard-and-land";
    setLanding(true);
    setError(null);
    try {
      if (accepting) {
        await api.accept(card.id, {
          land: true, ...(discard ? { discard: true } : {}), ...(owedName !== null ? { owed: true } : {}), ...(untested ? { untested: true } : {}),
        });
      } else if (id === "prepare-and-land") await api.land(card.id, false, owedName !== null, untested, true);
      else if (untested) await api.land(card.id, discard, owedName !== null, true);
      else if (owedName !== null) await api.land(card.id, discard, true);
      else await (discard ? api.land(card.id, true) : api.land(card.id));
      onLanded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not land the card.");
      setRefusals((n) => n + 1);
      setLanding(false);
    }
  }

  // While the plan is read the button stands greyed in its place, so it doesn't appear under a finger on Cancel.
  const mainId = accepting ? "accept-land" : "land";
  let actions: LaneActionState[] = plan
    ? landActions(plan)
    : planError
      ? []
      : [{ id: mainId, label: LANE_ACTION_LABEL[mainId], primary: true, enabled: false, reason: null }];
  if (accepting && plan) {
    // Land on main's buttons and reasons; the press that also accepts is named for it.
    actions = actions.map((action) =>
      action.id === "land" ? { ...action, id: "accept-land" as const, label: LANE_ACTION_LABEL["accept-land"] } : action);
  }
  return (
    <div
      ref={panel}
      className={styles.panel}
      role="group"
      aria-label={accepting ? `Accept ${card.title} and land it on main` : `Land ${card.title} on main`}
      tabIndex={takeFocus ? -1 : undefined}
      data-takes-escape
    >
      <p className={styles.heading}>
        {accepting ? "Accept" : "Land"} <em>{card.title}</em> {accepting ? "and land it on main?" : "on main?"}
      </p>
      {question !== null ? (
        <p className={styles.owedLine} role="note">
          {question}
        </p>
      ) : null}
      {planError ? (
        <p className={styles.error} role="alert">
          {planError}
        </p>
      ) : plan ? (
        <ShipPlanWarnings plan={plan} leaveOutNoTests={untested} />
      ) : null}
      {card.owed && owedName === null ? (
        <p className={styles.muted}>The card stays in Ship, on Home, until “{card.owed.name}” is done.</p>
      ) : null}
      <div className={styles.actions}>
        {actions.map((action) => (
          <Button
            key={action.id}
            compact
            icon={`laneActions.${action.id}`}
            variant={action.primary ? "primary" : "secondary"}
            disabled={landing || !action.enabled}
            title={action.reason ?? undefined}
            onClick={() => void land(action.id)}
          >
            {action.label}
          </Button>
        ))}
        <Button compact disabled={landing} onClick={cancel}>
          Cancel
        </Button>
      </div>
      {actions
        .filter((action) => !action.enabled && action.reason)
        .map((action) => (
          <p key={action.id} className={styles.muted}>
            {action.label}: {action.reason}
          </p>
        ))}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
