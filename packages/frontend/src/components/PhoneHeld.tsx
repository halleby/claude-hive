import { Icon } from "./ui/Icon";
import styles from "./PhoneHeld.module.css";

const NAME = "Holds the phone";

/**
 * A card's phone icon on Home, while one of its sessions holds the phone to use it over adb
 * (docs/changelog/2026-12-25-the-card-that-holds-the-phone.md).
 */
export function PhoneHeld({ className }: { className?: string }) {
  return (
    <span className={[styles.held, className].filter(Boolean).join(" ")} role="img" aria-label={NAME} title={NAME}>
      <Icon name="navigation.adb" size="md" />
    </span>
  );
}
