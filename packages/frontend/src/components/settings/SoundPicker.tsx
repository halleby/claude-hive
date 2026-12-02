import { useId } from "react";
import type { NotifyPlatform } from "@hive/shared";
import { Button } from "../ui/Button";
import styles from "./SoundPicker.module.css";

interface Props {
  /** The system the hive runs on. */
  platform: NotifyPlatform;
  /** The system sound names: macOS's sorted, Windows' three. */
  sounds: string[];
  /** The picked tile: "none", "default" or a name. */
  picked: string;
  /** The name whose play call is running. */
  playing: string | null;
  disabled: boolean;
  onPick: (sound: string) => void;
  onPlay: (sound: string) => void;
}

/** The Sound radio group under How: None, the system default and a tile for each system sound, each with its own play button. */
export function SoundPicker({ platform, sounds, picked, playing, disabled, onPick, onPlay }: Props) {
  const id = useId();
  const tile = (value: string, label: string, description?: string, play = false) => (
    <div
      key={value}
      className={styles.tile}
      data-picked={picked === value || undefined}
      data-playing={playing === value || undefined}
      data-disabled={disabled || undefined}
    >
      <label className={styles.pick}>
        <input
          type="radio"
          name={`${id}-sound`}
          className={styles.radio}
          checked={picked === value}
          disabled={disabled}
          onChange={() => onPick(value)}
        />
        <span className={styles.name}>{label}</span>
        {description ? <span className={styles.description}>{description}</span> : null}
      </label>
      {play ? (
        <Button
          size="sm"
          className={styles.play}
          icon="laneActions.start"
          aria-label={`Play ${value}`}
          disabled={disabled}
          onClick={() => onPlay(value)}
        />
      ) : null}
    </div>
  );
  return (
    <div className={styles.picker}>
      <div className={styles.heading}>
        <span id={`${id}-label`} className={styles.label}>Sound</span>
        <span className={styles.line}>
          {platform === "windows"
            ? "Played by the toast itself, so Do not disturb mutes it with the toast."
            : "Played with every notification."}
        </span>
      </div>
      <div role="radiogroup" aria-labelledby={`${id}-label`} className={styles.group}>
        {tile("none", "None")}
        {platform === "windows"
          ? tile("default", "Windows default", "Windows' own notification sound", true)
          : platform === "macos"
            ? tile("default", "macOS default", "macOS's own notification sound")
            : tile("default", "Default")}
        {sounds.length > 0 && platform !== "other" ? (
          <p className={styles.sectionLabel}>{platform === "windows" ? "Windows sounds" : "macOS sounds"}</p>
        ) : null}
        {sounds.map((name) => tile(name, name, undefined, true))}
      </div>
    </div>
  );
}
