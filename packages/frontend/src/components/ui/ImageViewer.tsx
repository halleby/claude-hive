import { useEffect, useRef } from "react";
import { imageUrl } from "../../api/client";
import { Button } from "./Button";
import styles from "./ImageViewer.module.css";

interface Props {
  open: boolean;
  /** The message's images, in order. */
  ids: string[];
  /** The one showing. */
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  /** "You · Refine · 10:41". */
  caption?: string;
  /** Where an id's picture comes from: a pasted image's URL when left out. */
  src?: (id: string) => string;
}

/**
 * A sent image at full size (docs/changelog/2026-12-23-pasted-images.md): a `<dialog>`
 * opened with showModal(), fitted to the window, with the caption and Close. Several images add "1 of 2" with Previous
 * and Next, which the arrow keys press too, and don't wrap around. Esc and a press beside the image close it. Open, it
 * carries `data-takes-escape`, so Esc stops no chat's reply. Nothing in it moves.
 */
export function ImageViewer({ open, ids, index, onIndex, onClose, caption, src = imageUrl }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const last = ids.length - 1;
  const step = (by: number) => {
    const next = index + by;
    if (next >= 0 && next <= last) onIndex(next);
  };

  return (
    <dialog
      ref={ref}
      className={styles.viewer}
      aria-label="Image"
      data-takes-escape={open || undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          step(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          step(1);
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && ids[index] ? (
        <div className={styles.inner}>
          <div
            className={styles.stage}
            onClick={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          >
            <img className={styles.image} src={src(ids[index])} alt={`Image ${index + 1} of ${ids.length}`} />
          </div>
          <div className={styles.bar}>
            <div className={styles.info}>
              {last > 0 ? (
                <span className={styles.count}>
                  {index + 1} of {ids.length}
                </span>
              ) : null}
              {caption ? <span>{caption}</span> : null}
            </div>
            {last > 0 ? (
              <>
                <Button aria-label="Previous image" disabled={index === 0} onClick={() => step(-1)}>
                  Previous
                </Button>
                <Button aria-label="Next image" disabled={index === last} onClick={() => step(1)}>
                  Next
                </Button>
              </>
            ) : null}
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
