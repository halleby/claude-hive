import { useCallback, useEffect, useRef, useState } from "react";
import { NOTIFY_KINDS, type NotificationSettingsPatch, type NotifyTexts, type ProjectSummary } from "@hive/shared";
import { api } from "../api/client";
import { useHiveEvents, useStreamOpen } from "../api/events";
import { ago } from "../components/ago";
import { Header } from "../components/Header";
import { notifyProblems } from "../components/notifyProblems";
import { useNotifySettings } from "../components/notifySettings";
import { useRemote } from "../components/remote";
import { PhoneAppPanel } from "../components/settings/PhoneAppPanel";
import { PhoneNotifications } from "../components/settings/PhoneNotifications";
import { RemoteAccessPanel } from "../components/settings/RemoteAccessPanel";
import { SoundPicker } from "../components/settings/SoundPicker";
import { TextsPanel } from "../components/settings/TextsPanel";
import { useTextDrafts } from "../components/settings/useTextDrafts";
import { Button } from "../components/ui/Button";
import { Panel } from "../components/ui/Panel";
import { Segmented } from "../components/ui/Segmented";
import { ProjectDot } from "../components/ui/ProjectDot";
import { Switch } from "../components/ui/Switch";
import { CARD_STATES, DENSITIES, SKINS, useTheme, type ThemeChoice } from "../components/theme";
import styles from "./Settings.module.css";

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const index = list.findIndex((x) => x.id === item.id);
  if (index === -1) return [...list, item];
  const next = list.slice();
  next[index] = item;
  return next;
}

const THEMES: { choice: ThemeChoice; label: string }[] = [
  { choice: "light", label: "Light" },
  { choice: "dark", label: "Dark" },
  { choice: "system", label: "Match system" },
];

/** The desktop's notification panels: whether notifications reach you, and what they tell you about. */
function DesktopNotifications() {
  const { settings, reload, set } = useNotifySettings();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  // A switch you just flipped shows its new state while the save runs; a failure puts the stored one back.
  const [pending, setPending] = useState<Record<string, boolean | string>>({});
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [draft, setDraft] = useTextDrafts(settings?.notifications.texts);
  // The test line reads the sound and the texts as they stand when the test ends, not as they were when it started.
  const latest = useRef({ settings, draft });
  latest.current = { settings, draft };

  const loadProjects = useCallback(async () => {
    try {
      setProjects((await api.listProjects()).projects);
      setProjectsError(null);
    } catch (err) {
      setProjectsError(err instanceof Error ? err.message : "Could not load the projects.");
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useStreamOpen(() => void loadProjects());
  useHiveEvents((event) => {
    if (event.type === "project.updated") setProjects((prev) => upsert(prev, event.project));
    else if (event.type === "project.deleted") setProjects((prev) => prev.filter((p) => p.id !== event.projectId));
  });

  async function save(key: string, value: boolean | string, run: () => Promise<void>) {
    setPending((prev) => ({ ...prev, [key]: value }));
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the setting.");
    } finally {
      setPending((prev) => {
        const { [key]: _gone, ...rest } = prev;
        return rest;
      });
    }
  }

  const saveSetting = (key: string, value: boolean | string, patch: NotificationSettingsPatch) =>
    save(key, value, async () => set(await api.patchSettings(patch)));

  async function sendTest() {
    setTesting(true);
    setTest(null);
    try {
      const result = await api.testNotification();
      if (result.ok) {
        const { settings: now, draft: typed } = latest.current;
        const sound = now?.notifications.sound ?? "default";
        const saved = now?.notifications.texts;
        const unsaved =
          saved && (typed.title !== saved.title || typed.subtitle !== saved.subtitle || typed.message !== saved.message);
        const platform = now?.status.platform;
        const defaultName = platform === "windows" ? "the Windows default sound" : platform === "macos" ? "the macOS default sound" : "the default sound";
        const withSound = sound === "none" ? "no sound" : sound === "default" ? defaultName : `the ${sound} sound`;
        setTest({
          ok: true,
          text:
            `Test notification sent, with ${withSound}.` +
            (result.doNotDisturb
              ? " Do not disturb is on, so Windows put it straight in Notification Center, without a sound."
              : " It reads as the card example under What a notification says.") +
            (unsaved ? " It used the saved texts, not what you typed." : ""),
        });
      } else setTest({ ok: false, text: result.message });
    } catch (err) {
      setTest({ ok: false, text: err instanceof Error ? err.message : "Could not send the test." });
    } finally {
      setTesting(false);
    }
  }

  async function playSound(name: string) {
    setPlaying(name);
    setError(null);
    try {
      const result = await api.playSound(name);
      if (!result.ok) setError(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not play the sound.");
    } finally {
      setPlaying((now) => (now === name ? null : now));
    }
  }

  let body;
  if (!settings) {
    body = <p className={styles.empty}>Loading the settings…</p>;
  } else {
    const { notifications: n, status } = settings;
    const problems = notifyProblems(status);
    const off = !n.enabled;
    const shown = (key: string, stored: boolean) => (pending[key] as boolean | undefined) ?? stored;
    body = (
      <>
        <Panel title="Can notifications reach you?" className={styles.panel} tone={problems.length > 0 ? "warning" : "default"}>
          {problems.length > 0 ? (
            <ul className={styles.problems}>
              {problems.map((problem) => (
                <li key={problem.id} className={styles.problem}>
                  <p>
                    {problem.text}
                    {problem.at ? <span className={styles.when}> {ago(problem.at, Date.now())}</span> : null}
                  </p>
                  {problem.fix ? <code className={styles.fix}>{problem.fix}</code> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Notifications reach you.
              {status.lastSentAt ? ` The last one was sent ${ago(status.lastSentAt, Date.now())}.` : ""}
            </p>
          )}
          <div className={styles.actions}>
            <Button compact disabled={testing} onClick={() => void sendTest()}>
              Send a test notification
            </Button>
            <Button compact variant="ghost" onClick={() => void reload({ check: true })}>
              Check again
            </Button>
          </div>
          {test ? (
            <p className={test.ok ? styles.ok : styles.error} role={test.ok ? "status" : "alert"}>
              {test.text}
            </p>
          ) : null}
          <p className={styles.note}>
            {status.platform === "windows"
              ? "If the test doesn't show, look in Notification Center (Windows key + N): Windows keeps toasts there without showing them while Do not disturb or a focus session is on."
              : "If the test doesn't show, macOS may be blocking it: System Settings › Notifications › terminal-notifier › Allow notifications. A Focus mode holds them back too."}
          </p>
        </Panel>
        <Panel title="Notifications" className={styles.panel}>
          <Switch
            label="Send notifications"
            checked={shown("enabled", n.enabled)}
            onChange={(v) => void saveSetting("enabled", v, { enabled: v })}
          />
        </Panel>
        <Panel title="What to notify about" className={styles.panel}>
          {NOTIFY_KINDS.map((kind) => (
            <Switch
              key={kind.id}
              label={kind.label}
              description={kind.description}
              disabled={off}
              checked={shown(`kind:${kind.id}`, n.kinds[kind.id])}
              onChange={(v) => void saveSetting(`kind:${kind.id}`, v, { kinds: { [kind.id]: v } })}
            />
          ))}
        </Panel>
        <Panel title="Projects" className={styles.panel}>
          {projects.map((project) => (
            <Switch
              key={project.id}
              label={
                <span className={styles.projectName}>
                  <ProjectDot color={project.color} />
                  {project.name}
                </span>
              }
              disabled={off}
              checked={shown(`project:${project.id}`, project.notify)}
              onChange={(v) =>
                void save(`project:${project.id}`, v, async () => {
                  const next = await api.setProjectNotify(project.id, v);
                  setProjects((prev) => upsert(prev, next));
                })
              }
            />
          ))}
          {projects.length === 0 && !projectsError ? <p className={styles.empty}>No projects yet.</p> : null}
          {projectsError ? (
            <p className={styles.error} role="alert">
              {projectsError}
            </p>
          ) : null}
        </Panel>
        <Panel title="How" className={styles.panel}>
          <SoundPicker
            platform={status.platform}
            sounds={settings.sounds}
            picked={String(pending.sound ?? n.sound)}
            playing={playing}
            disabled={off}
            onPick={(sound) => void saveSetting("sound", sound, { sound })}
            onPlay={(name) => void playSound(name)}
          />
          <Switch
            label="Stay quiet while the hive's page is in front of you"
            description="Paired phones stay quiet too while it's in front of you here, and get what they held back once it isn't, or after 5 minutes."
            // Never greyed: it holds paired phones' waits back whatever the desktop's own switches say
            // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Delivering to phones).
            checked={shown("quietInFront", n.quietInFront)}
            onChange={(v) => void saveSetting("quietInFront", v, { quietInFront: v })}
          />
        </Panel>
        <TextsPanel
          platform={status.platform}
          className={styles.panel}
          saved={n.texts}
          draft={draft}
          setDraft={setDraft}
          // Never greyed: paired phones' notifications use these texts too, whatever the desktop's own switches say
          // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Desktop Settings).
          disabled={false}
          saving={"texts" in pending}
          onSave={() => {
            const texts: NotifyTexts = { ...draft };
            void save("texts", true, async () => set(await api.patchSettings({ texts })));
          }}
        />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </>
    );
  }

  return <>{body}</>;
}

/**
 * The Settings page behind the ☰ menu: how the hive looks, kept in this browser, then whether notifications reach
 * you, and what they tell you about. On a paired phone the notifications are the phone's own.
 */
export function Settings() {
  const { remote } = useRemote();
  const { choice, systemDark, system, setChoice, skin, setSkin, density, setDensity, cardState, setCardState } = useTheme();
  return (
    <>
      <Header />
      <main className={styles.main}>
        <div>
          <h1 className={styles.title}>Settings</h1>
          <p className={styles.subtitle}>
            {remote ? "How the hive looks, and this phone's notifications." : "How the hive looks, and notifications when a card needs you."}
          </p>
        </div>
        {/* Needs nothing from the server, so it shows while the notification settings load or fail. The skin and the
            theme side by side: the theme picks the skin's light or dark version. Then the density and how a card shows
            its state, which the Board and Home follow. */}
        <Panel title="Look" className={styles.panel}>
          <div className={styles.lookRow}>
            <div className={styles.lookField}>
              <span className={styles.lookLabel}>Skin</span>
              <Segmented label="Skin" className={`${styles.themeChoice} ${styles.stackOnPhone}`}>
                {SKINS.map((entry) => (
                  <Button key={entry.skin} aria-pressed={skin === entry.skin} onClick={() => setSkin(entry.skin)}>
                    {entry.label}
                  </Button>
                ))}
              </Segmented>
            </div>
            <div className={styles.lookField}>
              <span className={styles.lookLabel}>Theme</span>
              <Segmented label="Theme" className={styles.themeChoice}>
                {THEMES.map((theme) => (
                  <Button key={theme.choice} aria-pressed={choice === theme.choice} onClick={() => setChoice(theme.choice)}>
                    {theme.label}
                  </Button>
                ))}
              </Segmented>
            </div>
          </div>
          <p className={styles.note}>
            {choice === "system"
              ? `Follows ${system}, and switches when ${system} does. ${system === "your system" ? "Your system" : system} is ${systemDark ? "dark" : "light"} now.`
              : "Kept in this browser, like the board's layout."}
          </p>
          <div className={styles.lookRow}>
            <div className={styles.lookField}>
              <span className={styles.lookLabel}>Density</span>
              <Segmented label="Density" className={styles.themeChoice}>
                {DENSITIES.map((entry) => (
                  <Button key={entry.density} aria-pressed={density === entry.density} onClick={() => setDensity(entry.density)}>
                    {entry.label}
                  </Button>
                ))}
              </Segmented>
              <p className={styles.lookHint}>Compact makes Home&apos;s entries rows and fits the Board to the window. What you read keeps its size.</p>
            </div>
            <div className={styles.lookField}>
              <span className={styles.lookLabel}>Card state</span>
              <Segmented label="Card state" className={`${styles.themeChoice} ${styles.stackOnPhone}`}>
                {CARD_STATES.map((entry) => (
                  <Button key={entry.style} aria-pressed={cardState === entry.style} onClick={() => setCardState(entry.style)}>
                    {entry.label}
                  </Button>
                ))}
              </Segmented>
              <p className={styles.lookHint}>How the Board&apos;s tiles and Home&apos;s entries show that a card needs you. The card page&apos;s track always shows it.</p>
            </div>
          </div>
        </Panel>
        <RemoteAccessPanel className={styles.panel} />
        {remote ? <PhoneAppPanel className={styles.panel} /> : null}
        {remote ? <PhoneNotifications className={styles.panel} /> : <DesktopNotifications />}
      </main>
    </>
  );
}
