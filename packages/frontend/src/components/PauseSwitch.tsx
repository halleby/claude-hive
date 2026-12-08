import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Switch } from "./ui/Switch";
import styles from "./PauseSwitch.module.css";

/** The switch's title, naming the role the pause holds back: the planner, or the developer on a route without Plan. */
export function pauseTitle(role: "planner" | "developer"): string {
  const lane = role === "planner" ? "Plan" : "Build";
  return `When it's on, the next sign-off leaves the card in ${lane}, paused, until you press Resume. It turns off once it has paused the card.`;
}

/**
 * The card's "Pause before the planner" switch (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md): every
 * sign-off reads it at the move. "Pause before the developer" on a route that leaves out Plan, where the pause holds the
 * card in Build. It flips at once and greys only while its own call runs; a refused call puts the old value back and
 * says why under it.
 */
export function PauseSwitch({
  cardId, on, developer = false, compact = false, className,
}: { cardId: string; on: boolean; developer?: boolean; compact?: boolean; className?: string }) {
  const [value, setValue] = useState(on);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(on), [on]);
  const role = developer ? "developer" : "planner";

  async function flip(next: boolean) {
    const before = value;
    setValue(next);
    setError(null);
    setBusy(true);
    try {
      await api.setPauseBeforePlanner(cardId, next);
    } catch (err) {
      setValue(before);
      setError(err instanceof Error ? err.message : "The switch couldn't change.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={[styles.wrap, className].filter(Boolean).join(" ")}>
      <Switch
        label={`Pause before the ${role}`}
        title={pauseTitle(role)}
        compact={compact}
        checked={value}
        disabled={busy}
        onChange={(next) => void flip(next)}
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
