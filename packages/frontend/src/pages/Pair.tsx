// What a phone gets until it's paired (docs/specs/2026-12-01-mobile-view-over-meshnet.md, The phone's way in; the look is
// docs/mockups/mobile-view-0f9098/phone.html, Pair). The hive serves the phone over https with a certificate from its own
// CA, so a phone first trusts that CA, from the Trust page the plain-http address shows. These pages use no
// secure-context API all the same: Trust runs over plain http.
import { useState, type FormEvent } from "react";
import type { PairResult } from "@hive/shared";
import { api } from "../api/client";
import { HiveMark } from "../components/HiveMark";
import { Button } from "../components/ui/Button";
import { Panel } from "../components/ui/Panel";
import styles from "./Pair.module.css";
import { TextField } from "../components/ui/TextField";

interface Props {
  /** The phone's cookie named a phone that was signed out on the desktop. */
  signedOut?: boolean;
  /** The phone's cookie is right, but it wasn't used for 90 days (docs/changelog/2026-12-23-unused-phones-expire.md). */
  expired?: boolean;
  /** Why the link's code didn't pair, shown above the passphrase field. */
  linkError?: string | null;
  /** This phone just paired, by the link or the passphrase. */
  paired?: boolean;
  onPaired: (result: PairResult) => void;
  onHome: () => void;
}

function Brand() {
  return (
    <p className={styles.brand}>
      <HiveMark />
      <span>Claude Hive</span>
    </p>
  );
}

/** Where a phone downloads the hive's CA certificate. */
export const CA_DOWNLOAD = "/hive-ca.crt";

/**
 * The page plain http on the Meshnet address shows: how to install and trust the hive's certificate, once per phone,
 * and then the same path over https. It asks the hive nothing: the API answers only over https.
 */
export function Trust({ host, path }: { host: string; path: string }) {
  return (
    <main className={styles.page}>
      <Brand />
      <Panel className={styles.panel}>
        <h1 className={styles.title}>Trust the hive on this phone</h1>
        <p className={styles.text}>
          The phone reaches the hive over https, with a certificate the hive made for itself. Install it and trust it
          once; after that, open the hive.
        </p>
        <ol className={styles.steps}>
          <li>
            <strong>iPhone:</strong> download the certificate and allow it. In Settings, tap Profile Downloaded, then
            Install. Then turn on Claude Hive CA in Settings › General › About › Certificate Trust Settings.
          </li>
          <li>
            <strong>Android:</strong> download the certificate. Then in Settings › Security › Encryption &amp;
            credentials › Install a certificate, choose CA certificate and pick it. The way there differs a little
            between phones.
          </li>
        </ol>
        <p className={styles.note}>
          Before you trust it, check that its SHA-256 fingerprint matches the one in Settings › Remote access on your
          desktop.
        </p>
        <a className={styles.action} href={CA_DOWNLOAD} download="Claude Hive CA.crt">
          Download the certificate
        </a>
        <a className={styles.action} data-variant="primary" href={`https://${host}${path}`}>
          Open the hive
        </a>
      </Panel>
    </main>
  );
}

/** The only thing on a first load that can't reach the hive: the cause is nearly always Meshnet being off. */
export function CantReach({ onRetry }: { onRetry?: () => void }) {
  return (
    <main className={styles.page}>
      <p className={styles.unreachable} role="alert">
        Can't reach the hive. Check that Meshnet is on, on this phone and on your desktop.
      </p>
      {onRetry ? (
        <Button compact onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </main>
  );
}

export function Pair({ signedOut = false, expired = false, linkError = null, paired = false, onPaired, onHome }: Props) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (paired) {
    return (
      <main className={styles.page}>
        <Brand />
        <Panel className={styles.panel}>
          <h1 className={styles.title}>This phone is paired</h1>
          <p className={styles.ok} role="status">
            ✓ Paired with the hive on your desktop.
          </p>
          <p className={styles.text}>
            It stays signed in while you use it, and has to pair again after 90 days without use. To sign it out, press Sign
            out all phones, or turn Remote access off, in Settings on your desktop.
          </p>
          <Button variant="primary" className={styles.wide} onClick={onHome}>
            Go to Home
          </Button>
        </Panel>
      </main>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || passphrase.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      onPaired(await api.pair({ passphrase }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pair this phone.");
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <Brand />
      <Panel className={styles.panel}>
        <form className={styles.form} aria-label="Pair this phone" onSubmit={(event) => void submit(event)}>
          <h1 className={styles.title}>Pair this phone</h1>
          {linkError ? (
            <>
              <p className={styles.error} role="alert">
                {linkError}
              </p>
              <p className={styles.text}>
                Press <strong>Pair a phone</strong> in Settings on your desktop for a new one, or type the passphrase it
                shows here.
              </p>
            </>
          ) : expired || signedOut ? (
            <>
              <p className={styles.error} role="alert">
                {expired
                  ? "This phone wasn't used for 90 days, so the hive signed it out."
                  : "This phone was signed out on your desktop."}
              </p>
              <p className={styles.text}>
                Pair it again to get back in: press <strong>Pair a phone</strong> in Settings on your desktop, then scan
                its code or type its passphrase here.
              </p>
            </>
          ) : (
            <p className={styles.text}>
              This phone isn't paired with the hive yet. On your desktop, open Settings, and press{" "}
              <strong>Pair a phone</strong> under Remote access. Then scan its code with this phone, or type its
              passphrase here.
            </p>
          )}
          <label className={styles.field}>
            Passphrase
            <TextField
              className={styles.control}
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              placeholder="four words"
            />
          </label>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" className={styles.wide} disabled={busy || passphrase.trim() === ""}>
            Pair
          </Button>
          <p className={styles.note}>A passphrase works once, for 10 minutes.</p>
        </form>
      </Panel>
    </main>
  );
}
