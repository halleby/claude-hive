// What the hive is on this phone: a real app, a Chrome shortcut or a Chrome tab, on a paired phone's Settings after the
// Remote access line (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The phone's Settings). In an
// app window it explains Chrome's own copy-the-URL notification; on a shortcut it offers steps to try for a real app.
import { useEffect, useRef, useState } from "react";
import { useStandalone } from "../phone";
import { useAppKind } from "../phoneApp";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";
import styles from "./PhoneAppPanel.module.css";

const TITLES = {
  app: "Claude Hive is installed as an app",
  shortcut: "Claude Hive is a Chrome shortcut, not an app",
  tab: "Claude Hive is open in Chrome",
} as const;

/** Chrome's own notification in an app window, a real app's or a shortcut's: some phones show it for both. */
function ChromeNote() {
  return (
    <p className={styles.note}>
      While the app is open, Chrome may add a notification of its own: “Tap to copy the URL for this app”. It's Chrome's,
      not the hive's. To hide it, touch and hold it in the shade, tap the gear, and turn off just that kind.
    </p>
  );
}

export function PhoneAppPanel({ className }: { className?: string }) {
  const kind = useAppKind();
  const standalone = useStandalone();
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  // Nothing until the first answer, so the panel never says the wrong kind first.
  if (!kind) return null;
  const origin = window.location.origin;

  function say(next: "copied" | "failed") {
    setCopied(next);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 2000);
  }

  // A page without a clipboard says so instead of throwing; the address stays on screen to type either way.
  function copy() {
    if (!navigator.clipboard) return say("failed");
    try {
      navigator.clipboard.writeText(origin).then(
        () => say("copied"),
        () => say("failed"),
      );
    } catch {
      say("failed");
    }
  }

  return (
    <Panel title={TITLES[kind]} className={className}>
      <div className={styles.body}>
        {kind === "app" ? (
          <>
            <p className={styles.line}>Android lists it in Settings › Apps, and its notifications say Claude Hive.</p>
            {standalone ? null : (
              <p className={styles.line}>You're in a Chrome tab now: open Claude Hive from your home screen.</p>
            )}
            <ChromeNote />
          </>
        ) : null}
        {kind === "shortcut" ? (
          <>
            <p className={styles.line}>
              Chrome put the hive on your home screen as a shortcut, so Android files the hive's notifications under
              Chrome.
            </p>
            <ChromeNote />
            <p className={styles.note}>Leave Chrome's Sites notifications on, since the hive's own come through them.</p>
            <h3 className={styles.sub}>Try installing it as an app</h3>
            <p className={styles.note}>
              Chrome makes a real app only when Google builds one for this address, and it may not.
            </p>
            <ol className={styles.steps}>
              <li>Touch and hold Claude Hive on the home screen, and remove it. The pairing stays, since it lives in Chrome.</li>
              <li>
                <span className={styles.step}>
                  In Chrome, open <code className={styles.address}>{origin}</code>.
                </span>{" "}
                <span className={styles.actions}>
                  <Button compact onClick={copy}>
                    {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy the address"}
                  </Button>
                </span>
              </li>
              <li>Tap ⋮ › Install app, or ⋮ › Add to home screen › Install. Not Create shortcut.</li>
              <li>
                Wait for Chrome to say Claude Hive is installed. Google builds the app, so the phone needs the internet
                for this.
              </li>
              <li>
                Open Claude Hive from the home screen. This panel then says which one you got. If it's still a shortcut,
                Chrome or Google wouldn't make an app for this address, and the shortcut keeps working as it does now.
              </li>
            </ol>
          </>
        ) : null}
        {kind === "tab" ? (
          <p className={styles.line}>
            Install it as an app with ☰ › Install as an app, or Chrome's ⋮ › Install app. Add to home screen › Create
            shortcut makes only a shortcut.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
