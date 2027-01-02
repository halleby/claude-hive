import type { NextState } from "./next";
import { Switch } from "./ui/Switch";
import styles from "./AutoModeSwitch.module.css";

const WHAT_IT_DOES =
  "When a project has no card from Refine through Ship, the hive starts its first idea in Next. It never starts an idea you parked, nor a suggestion you haven't added, and starts nothing while the usage limit holds.";

/**
 * Auto mode's one switch (docs/changelog/2026-12-12-up-next.md, docs/specs/2026-12-12-next-on-its-own-page.md): saved
 * in the hive, drawn in Settings and on the Next page. It reads no state of its own: each page hands it its one
 * `useNext()` state, so both set `PATCH /api/next` and show the hive's answer. Under it, why the last press failed, or,
 * before any read answers, why the read failed.
 */
export function AutoModeSwitch({ next, label, brief = false }: {
  next: NextState;
  label: string;
  /** Beside a page's buttons, in the Next page's head: as high as they are, with what it does as its tooltip. */
  brief?: boolean;
}) {
  const { view, autoError, loadError, setAuto } = next;
  return (
    <div className={styles.wrap}>
      <Switch
        label={label}
        description={brief ? undefined : WHAT_IT_DOES}
        title={brief ? WHAT_IT_DOES : undefined}
        compact={brief}
        setting={!brief}
        checked={view?.auto ?? false}
        disabled={!view}
        onChange={(on) => void setAuto(on)}
      />
      {autoError ? (
        <p className={styles.error} role="alert">
          Couldn&apos;t save Auto mode: {autoError}
        </p>
      ) : !view && loadError ? (
        <p className={styles.note}>Couldn&apos;t read Auto mode: {loadError}</p>
      ) : null}
    </div>
  );
}
