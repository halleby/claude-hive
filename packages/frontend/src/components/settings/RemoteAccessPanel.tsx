// Settings › Remote access (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Settings: Remote access; the look is
// docs/mockups/mobile-view-0f9098/settings.html). Managed from the desktop only: over Meshnet it says so and asks nothing.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PhoneApp, PhoneNotifications, RemoteInfo } from "@hive/shared";
import { api } from "../../api/client";
import { useHiveEvents, useStreamOpen } from "../../api/events";
import { ago } from "../ago";
import { useRemote } from "../remote";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Panel } from "../ui/Panel";
import { Switch } from "../ui/Switch";
import { QrCode } from "./QrCode";
import { SettingBlock, SettingRow, SettingRows } from "./SettingRow";
import styles from "./RemoteAccessPanel.module.css";

export function RemoteAccessPanel({ className }: { className?: string }) {
  const { remote } = useRemote();
  if (remote) {
    return (
      <Panel title="Remote access" className={className}>
        <p className={styles.off}>Remote access is managed on your desktop.</p>
      </Panel>
    );
  }
  return <DesktopPanel className={className} />;
}

/**
 * What a phone's notifications chip says. A blocked phone names who keeps the switch: Android for a real app, Chrome
 * for a shortcut, a tab or a phone that hasn't reported yet (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md).
 */
function notificationsChip(notifications: PhoneNotifications, app: PhoneApp | null): string {
  switch (notifications) {
    case "on":
      return "Notifications on";
    case "off":
      return "Notifications off";
    case "blocked":
      return app === "installed" ? "Android blocks notifications" : "Chrome blocks notifications";
    default:
      return "Notifications not turned on";
  }
}

/** What the phone said it runs as: a real app, a Chrome shortcut or a Chrome tab. */
const APP_CHIP: Record<PhoneApp, string> = {
  installed: "Installed",
  shortcut: "Chrome shortcut",
  browser: "In Chrome",
};

function clock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "today 14:02", or "3 Dec 14:02" for another day. */
function when(iso: string, now: number): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (at.toDateString() === new Date(now).toDateString()) return `today ${time}`;
  return `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
}

/** Sign out asks first. It takes the focus, since the button that opened it is gone. */
function SignOutConfirm({ label, question, action, busy, onConfirm, onCancel }: {
  label: string;
  question: string;
  action: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div ref={box} className={styles.confirm} role="group" aria-label={label} tabIndex={-1}>
      <p>{question}</p>
      <div className={styles.actions}>
        <Button compact variant="danger" disabled={busy} onClick={onConfirm}>
          {action}
        </Button>
        <Button compact disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function DesktopPanel({ className }: { className?: string }) {
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The switch you just flipped shows its new state while the save runs.
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  // What Sign out asks about: one phone, by its id, or all of them.
  const [confirming, setConfirming] = useState<{ phone: string } | "all" | null>(null);
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Pair again, on an expired phone's row, opens the code above the list: it takes the focus, so it's in view.
  const pairingRef = useRef<HTMLDivElement>(null);
  const [showPairing, setShowPairing] = useState(false);
  const pairingOpen = info?.pairing != null;
  useEffect(() => {
    if (!showPairing || !pairingOpen) return;
    setShowPairing(false);
    pairingRef.current?.focus();
  }, [showPairing, pairingOpen]);

  const load = useCallback(async () => {
    try {
      setInfo(await api.remote());
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not read Remote access.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useStreamOpen(() => void load());
  useHiveEvents((event) => {
    if (event.type === "remote.updated") void load();
  });
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const expiresAt = info?.pairing?.expiresAt ?? null;
  const left = expiresAt === null ? null : Math.ceil((Date.parse(expiresAt) - now) / 1000);
  // The countdown ticks while an offer is open, and the offer is read again once it runs out.
  useEffect(() => {
    if (expiresAt === null) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [expiresAt]);
  const expired = left !== null && left <= 0;
  useEffect(() => {
    if (expired) void load();
  }, [expired, load]);

  async function run(action: () => Promise<RemoteInfo>) {
    setBusy(true);
    setError(null);
    try {
      setInfo(await action());
      setLoadError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not do that.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(on: boolean) {
    setPendingOn(on);
    setConfirming(null);
    await run(() => api.patchRemote(on));
    setPendingOn(null);
  }

  function say(next: "copied" | "failed") {
    setCopied(next);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 2000);
  }

  // Plain http has no clipboard: say so instead of throwing.
  function copy(text: string) {
    if (!navigator.clipboard) return say("failed");
    navigator.clipboard.writeText(text).then(
      () => say("copied"),
      () => say("failed"),
    );
  }

  const head = (on: boolean) => (
    <Switch
      setting
      label="Let your phone in over Meshnet"
      description="The hive also answers on this desktop's Meshnet address, and only to a phone you've paired. The Wi-Fi and the LAN still can't reach it. Here on localhost nothing changes."
      checked={pendingOn ?? on}
      disabled={busy}
      onChange={(v) => void toggle(v)}
    />
  );
  const errorLine = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

  if (info === null) {
    return (
      <Panel title="Remote access" className={className}>
        <SettingRows>
          <SettingBlock>
            {loadError ? (
              // Not an alert: Settings' other panels own the page's alerts, and a hive that isn't there says so everywhere.
              <p className={styles.error}>{loadError}</p>
            ) : (
              <p className={styles.off}>Loading Remote access…</p>
            )}
          </SettingBlock>
        </SettingRows>
      </Panel>
    );
  }

  if (!info.on) {
    return (
      <Panel title="Remote access" className={className}>
        <SettingRows>
          <SettingBlock>
            {head(false)}
            <SettingRow>
              <p className={styles.off}>Off: the hive answers only on this desktop.</p>
              {errorLine}
            </SettingRow>
          </SettingBlock>
        </SettingRows>
      </Panel>
    );
  }

  const up = info.address !== null;
  const pairing = info.pairing;
  const phones = info.phones;
  const isConfirming = (id: string) => confirming !== null && confirming !== "all" && confirming.phone === id;

  const seen = (phone: RemoteInfo["phones"][number]) => (
    <span className={styles.phoneWhen}>
      Paired {when(phone.pairedAt, now)} · last seen {ago(phone.lastSeenAt, now)}
    </span>
  );

  return (
    <Panel title="Remote access" className={className}>
      <SettingRows>
        <SettingBlock>
          {head(true)}
          <SettingRow>
            {up ? (
              <div className={styles.status} role="status">
                <p className={styles.statusLine}>✓ Meshnet is up. Open this on your phone:</p>
                <div className={styles.address}>
                  <code>{info.address}</code>
                  <Button compact onClick={() => copy(info.address!)}>
                    {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy"}
                  </Button>
                </div>
                <p className={styles.statusNote}>
                  If the phone can't open it, check that this desktop's firewall lets Node accept connections, and that NordVPN
                  lets the phone reach this device.
                </p>
              </div>
            ) : (
              <div className={styles.status} data-tone="warning" role="alert">
                <p className={styles.statusLine}>{info.problem ?? "Meshnet isn't up, so your phone can't reach the hive."}</p>
                <p className={styles.statusNote}>
                  {info.problem
                    ? "The hive still runs here, on localhost."
                    : "The hive still runs here, on localhost. Turn Meshnet on in NordVPN, then check again."}
                </p>
                <div className={styles.actions}>
                  <Button compact disabled={busy} onClick={() => void run(() => api.checkRemote())}>
                    Check again
                  </Button>
                </div>
              </div>
            )}
          </SettingRow>
        </SettingBlock>

        {up && info.certificate ? (
          <SettingRow heading name="Trust the hive on the phone">
            <div className={styles.pairing} role="group" aria-label="Trust the hive on the phone">
              <div className={styles.qr}>
                <QrCode link={info.certificate.url} label="Code for the page that installs the hive's certificate" />
              </div>
              <div className={styles.pairingText}>
                <p>
                  <strong>Once per phone, before you pair it.</strong> Scan this, or open{" "}
                  <strong>{info.certificate.url}</strong> on the phone, and follow its steps to install and trust the
                  hive's own certificate. The phone then reaches the hive over https.
                </p>
                <p>Its SHA-256 fingerprint, to check on the phone before you trust it:</p>
                <p className={styles.link}>{info.certificate.fingerprint}</p>
              </div>
            </div>
          </SettingRow>
        ) : null}

        <SettingRow heading name="Pair a phone">
          {pairing ? (
            <div ref={pairingRef} className={styles.pairing} role="group" aria-label="Pair a phone" tabIndex={-1}>
              <div className={styles.qr}>
                <QrCode link={pairing.link} />
              </div>
              <div className={styles.pairingText}>
                <p>
                  <strong>Scan this with your phone's camera.</strong> It opens the hive on the phone and pairs it.
                </p>
                <p>
                  Or open <strong>{info.address}</strong> on the phone, and type this passphrase:
                </p>
                <p className={styles.pass}>{pairing.passphrase}</p>
                <p className={styles.link}>One-time link: {pairing.link}</p>
                <p className={styles.timer}>
                  The code and the passphrase work once, for 10 minutes · <span>{clock(left ?? 0)}</span> left
                </p>
                <div className={styles.actions}>
                  <Button compact disabled={busy} onClick={() => void run(() => api.cancelPairing())}>
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className={styles.actions}>
                <Button variant="primary" disabled={!up || busy} onClick={() => void run(() => api.openPairing())}>
                  Pair a phone
                </Button>
              </div>
              {up ? null : (
                <p className={styles.note}>
                  {info.problem ? "Pair a phone: the hive isn't listening on Meshnet." : "Pair a phone: Meshnet isn't up."}
                </p>
              )}
            </>
          )}
        </SettingRow>

        <SettingRow heading name="Paired phones">
          {phones.length > 0 ? (
            <ul className={styles.phones}>
              {phones.map((phone) => (
                <li key={phone.id} className={styles.phone}>
                  <div className={styles.phoneWords}>
                    <span className={styles.phoneName}>{phone.name}</span>
                    {phone.expired ? (
                      <>
                        <span className={styles.chips}>
                          <Chip>Expired</Chip>
                        </span>
                        {seen(phone)}
                        <span className={styles.phoneWhen}>Not used for 90 days.</span>
                      </>
                    ) : (
                      <>
                        <span className={styles.chips}>
                          {phone.app && APP_CHIP[phone.app] ? <Chip>{APP_CHIP[phone.app]}</Chip> : null}
                          <Chip className={phone.notifications === "blocked" ? styles.notifyWarning : undefined}>
                            {notificationsChip(phone.notifications, phone.app)}
                          </Chip>
                        </span>
                        {seen(phone)}
                        <span className={styles.phoneWhen}>Its notifications are set on the phone.</span>
                        {/* Promises no app: Chrome or Google may refuse one for this address. */}
                        {phone.app === "shortcut" ? (
                          <span className={styles.phoneWhen}>Its Settings has steps to try for a real app.</span>
                        ) : null}
                      </>
                    )}
                  </div>
                  {isConfirming(phone.id) ? (
                    <SignOutConfirm
                      label={`Sign out ${phone.name}`}
                      question={`Sign out ${phone.name}, paired ${when(phone.pairedAt, now)}? It has to pair again before it gets back in, and gets no more notifications.${phones.length > 1 ? " Your other phones stay signed in." : ""}`}
                      action="Sign out"
                      busy={busy}
                      onConfirm={() => {
                        setConfirming(null);
                        void run(() => api.signOutPhone(phone.id));
                      }}
                      onCancel={() => setConfirming(null)}
                    />
                  ) : (
                    <span className={styles.phoneActions}>
                      {phone.expired ? (
                        <Button
                          compact
                          aria-label={`Pair again: ${phone.name}`}
                          disabled={!up || busy}
                          onClick={() => {
                            setShowPairing(true);
                            if (!pairing) void run(() => api.openPairing());
                          }}
                        >
                          Pair again
                        </Button>
                      ) : null}
                      <Button
                        compact
                        aria-label={`Sign out ${phone.name}`}
                        disabled={busy}
                        onClick={() => setConfirming({ phone: phone.id })}
                      >
                        Sign out
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>No phone is paired yet.</p>
          )}
          <p className={styles.note}>
            Notifications reach a phone through Google's push service, encrypted so Google can't read them. The phone still
            reaches the hive only over Meshnet.
          </p>
          {confirming === "all" ? (
            <SignOutConfirm
              label="Sign out all phones"
              question="Sign out all phones? Each one has to pair again before it gets back in, and gets no more notifications."
              action="Sign out all phones"
              busy={busy}
              onConfirm={() => {
                setConfirming(null);
                void run(() => api.signOutPhones());
              }}
              onCancel={() => setConfirming(null)}
            />
          ) : (
            <>
              <div className={styles.actions}>
                <Button compact disabled={phones.length === 0 || busy} onClick={() => setConfirming("all")}>
                  Sign out all phones
                </Button>
              </div>
              {phones.length > 0 ? null : <p className={styles.note}>Sign out all phones: no phone is paired.</p>}
            </>
          )}
          <p className={styles.note}>Turning Remote access off signs out every paired phone too, and stops their notifications.</p>
          {errorLine}
        </SettingRow>
      </SettingRows>
    </Panel>
  );
}
