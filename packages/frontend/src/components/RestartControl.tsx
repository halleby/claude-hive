import { Button } from "./ui/Button";
import type { IconName } from "../icons/icons";
import { usePhoneWidth } from "./phone";
import { useRestart } from "./restart";
import { controlLine } from "./restartWords";

/**
 * The header's one restart control, before the usage meter (docs/specs/2026-12-02-restart-and-update-the-hive-from-its-pag.md,
 * The page): the update notice, the check, or the wait. It opens the panel and holds no other button. Nothing shows when
 * Restart and update is off, when nothing is new while idle, and on a phone.
 */
export function RestartControl() {
  const { info, panelOpen, openPanel, closePanel } = useRestart();
  const phone = usePhoneWidth();
  if (!info || phone) return null;
  const text = controlLine(info);
  if (text === null) return null;
  const icon: IconName =
    info.phase === "checking" ? "badges.working" : info.phase === "idle" ? "navigation.update" : "navigation.restart";
  return (
    <Button
      compact
      icon={icon}
      data-restart-opener
      aria-expanded={panelOpen}
      onClick={() => (panelOpen ? closePanel() : openPanel())}
    >
      {text}
    </Button>
  );
}
