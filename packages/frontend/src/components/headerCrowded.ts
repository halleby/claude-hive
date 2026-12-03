import { controlLine } from "./restartWords";
import { useRestart } from "./restart";
import { useUsage } from "./usage";

/**
 * Whether the desktop header is short of room: the update notice or the usage-limit line shows, and either one makes
 * the bar wrap. Then the version leaves the header and shows in ☰ (a phone always has it there). Header and
 * HeaderMenu read this one answer, so the version shows in exactly one of the two.
 */
export function useHeaderCrowded(): boolean {
  const { info } = useRestart();
  const usage = useUsage();
  return (info !== null && info !== undefined && controlLine(info) !== null) || Boolean(usage.limit);
}
