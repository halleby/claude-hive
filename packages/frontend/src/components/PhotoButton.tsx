import { useRef } from "react";
import type { ImageTrayState } from "./useImageTray";
import { Button } from "./ui/Button";
import styles from "./PhotoButton.module.css";

/**
 * Picks photos where there's no paste or drop (docs/changelog/2026-12-23-pasted-images.md): on a phone the file input
 * opens the system's photo picker. The input is hidden, and the button is what you press.
 */
export function PhotoButton({ tray, disabled = false }: { tray: ImageTrayState; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button compact variant="ghost" className={styles.button} disabled={disabled} onClick={() => input.current?.click()}>
        Add a photo
      </Button>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        data-testid="photo-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          // Emptied, so picking the same photo again is a change too.
          event.target.value = "";
          if (files.length > 0) tray.add(files);
        }}
      />
    </>
  );
}
