import type { ReactNode } from "react";
import { imageUrl } from "../api/client";
import { usePicksPhotos } from "./phone";
import { PhotoButton } from "./PhotoButton";
import type { ImageTrayState } from "./useImageTray";
import { Icon } from "./ui/Icon";
import styles from "./ImageTray.module.css";

/**
 * The images in a box, as a row of thumbnails above it, each with a ✕, dimmed while it uploads; the red line for what
 * didn't go in; and the line a drag shows (docs/changelog/2026-12-23-pasted-images.md).
 */
export function ImageTray({ tray, disabled = false }: { tray: ImageTrayState; disabled?: boolean }) {
  const { images, error, dragging } = tray;
  const touch = usePicksPhotos();
  if (images.length === 0 && !error && !dragging) return null;
  return (
    <div className={styles.tray}>
      {images.length > 0 ? (
        <ul className={styles.thumbs} aria-label="Images to send">
          {images.map((image) => (
            <li key={image.key} className={styles.thumb} data-state={image.state}>
              {/* The hive's own copy, so an empty frame until it's uploaded: the page's policy shows no picture from a blob:. */}
              {image.id ? (
                <img className={styles.image} src={imageUrl(image.id)} alt="Image to send" />
              ) : (
                <span className={styles.image} role="img" aria-label="Image to send" />
              )}
              <button
                type="button"
                className={styles.remove}
                aria-label="Remove image"
                disabled={disabled}
                onClick={(event) => {
                  focusAfter(event.currentTarget, !touch);
                  tray.remove(image.key);
                }}
              >
                <Icon name="navigation.close" size="md" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {dragging ? <p className={styles.drop}>Drop to add the image</p> : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Where the focus goes as a ✕ takes itself away: the next ✕, else the one before it, else the box, so your place isn't
 * lost. Not the box on touch, where it would open the keyboard.
 */
function focusAfter(button: HTMLButtonElement, toBox: boolean): void {
  const all = [...(button.closest("ul")?.querySelectorAll("button") ?? [])];
  const at = all.indexOf(button);
  const next = all[at + 1] ?? all[at - 1];
  if (next) return next.focus();
  if (!toBox) return;
  let around = button.parentElement;
  while (around && !around.querySelector("textarea, input[type='text']")) around = around.parentElement;
  around?.querySelector<HTMLElement>("textarea, input[type='text']")?.focus();
}

interface HeadProps {
  tray: ImageTrayState;
  /** The box's label, at the start of the row; left out, the row holds only the way in. */
  label?: ReactNode;
  /** The box is locked: its images' ✕ and Add a photo are greyed. */
  disabled?: boolean;
  /** Says "Paste or drop images" on a computer. Off where the box is one of several, such as a question's own words. */
  hint?: boolean;
}

/**
 * What stands above a box that takes images: its label with the way in at the row's end, "Paste or drop images" on a
 * computer and the Add a photo button on touch, then the tray.
 */
export function ImageHead({ tray, label, disabled = false, hint = true }: HeadProps) {
  const picks = usePicksPhotos();
  const wayIn = picks ? <PhotoButton tray={tray} disabled={disabled} /> : hint ? <span className={styles.hint}>Paste or drop images</span> : null;
  const row = label !== undefined || wayIn !== null;
  if (!row && tray.count === 0 && !tray.error && !tray.dragging) return null;
  return (
    <div className={styles.head}>
      {row ? (
        <div className={styles.labelRow}>
          {label}
          {wayIn}
        </div>
      ) : null}
      <ImageTray tray={tray} disabled={disabled} />
    </div>
  );
}

/** What the element around a box spreads to take paste and drops; it is marked while a file is over it. */
export function imageBox(tray: ImageTrayState, disabled = false) {
  return disabled ? {} : { ...tray.handlers, "data-image-drop": tray.dragging || undefined };
}

interface FieldProps extends Omit<HeadProps, "label"> {
  label?: string;
  /** Gives the label its text style when the box's own form doesn't style it from the parent. */
  labelClassName?: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** A form's box with its images: the head, then the box. It takes paste and drops anywhere inside. */
export function ImageField({ tray, label, labelClassName, htmlFor, className, disabled = false, hint, children }: FieldProps) {
  return (
    <div className={[styles.field, className].filter(Boolean).join(" ")} {...imageBox(tray, disabled)}>
      <ImageHead
        tray={tray}
        disabled={disabled}
        hint={hint}
        label={
          label === undefined ? undefined : (
            <label className={labelClassName} htmlFor={htmlFor}>
              {label}
            </label>
          )
        }
      />
      {children}
    </div>
  );
}
