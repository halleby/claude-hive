import { useCallback, useState } from "react";

/**
 * For a row that takes the focus as it opens: what had the focus before, given it back when the row is cancelled, so a
 * question opened from a text box's `/` list puts the cursor back in the box. Nothing happens when that's gone.
 */
export function useFocusGivenBack(): () => void {
  // Read while rendering for the first time, before the row takes the focus.
  const [from] = useState(() => document.activeElement);
  return useCallback(() => {
    if (from instanceof HTMLElement && from.isConnected && from !== document.body) from.focus({ preventScroll: true });
  }, [from]);
}
