// The phone's own notification panels, on a paired phone's Settings in place of the desktop's
// (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's screens, Settings).
import { useCallback, useEffect, useState } from "react";
import { NOTIFY_KINDS, type PhoneNotifyPatch, type PhoneSettings, type ProjectSummary } from "@hive/shared";
import { api } from "../../api/client";
import { useHiveEvents, useStreamOpen } from "../../api/events";
import { type AppKind, useAppKind } from "../phoneApp";
import { closeStatusNotification, readPermission, turnOn, usePhoneSettings } from "../phonePush";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";
import { ProjectDot } from "../ui/ProjectDot";
import { Switch } from "../ui/Switch";
import styles from "./PhoneNotifications.module.css";

// Who keeps the hive's notifications follows what the hive is on this phone
// (docs/specs/2026-12-03-install-the-phone-app-as-a-real-android.md, The blocked hint): a real app's are Android's,
// under Claude Hive; a shortcut's and a tab's are Chrome's, for the page's origin.

/** The blocked warning's title, as Home's warning words it. */
export function blockedTitle(kind: AppKind): string {
  return kind === "app" ? "Android blocks notifications from Claude Hive" : "Chrome blocks notifications from the hive";
}

/** Where the switch that unblocks the hive's notifications is, on Home and in Settings. */
export function blockedFix(kind: AppKind, origin: string): string {
  return kind === "app"
    ? "Allow them in Android's Settings › Apps › Claude Hive › Notifications. Android won't ask again from here."
    : `Allow them in Chrome: ⋮ › Settings › Site settings › Notifications › ${origin}. If that's already allowed, turn on Chrome's notifications in Android's Settings › Apps › Chrome › Notifications. Chrome won't ask again from here.`;
}

/** Who asks for the permission, and who grants it: Android for a real app, Chrome otherwise. */
function asker(kind: AppKind): string {
  return kind === "app" ? "Android" : "Chrome";
}

type Stage = "not-asked" | "blocked" | "on";

function upsert(list: ProjectSummary[], item: ProjectSummary): ProjectSummary[] {
  const index = list.findIndex((x) => x.id === item.id);
  if (index === -1) return [...list, item];
  const next = list.slice();
  next[index] = item;
  return next;
}

export function PhoneNotifications({ className }: { className?: string }) {
  const { settings, set } = usePhoneSettings();
  const kind = useAppKind();
  const [permission, setPermission] = useState(readPermission);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      setProjects((await api.listProjects()).projects);
    } catch {
      // The project switches stay empty; the rest of the panel works.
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

  // Until the kind is known too, so the panel never names the wrong settings path first.
  if (!settings || !kind) {
    return (
      <Panel title="Notifications on this phone" className={className}>
        <p className={styles.note}>Loading this phone's notifications…</p>
      </Panel>
    );
  }

  const stage: Stage =
    permission === "denied" ? "blocked" : settings.subscribed && permission === "granted" ? "on" : "not-asked";
  const on = stage === "on" && settings.notify.enabled;
  const problem = settings.problem;
  const shown = (key: string, stored: boolean) => pending[key] ?? stored;

  async function save(key: string, value: boolean, patch: PhoneNotifyPatch) {
    setPending((prev) => ({ ...prev, [key]: value }));
    setError(null);
    try {
      set(await api.patchPhone({ notify: patch }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the setting.");
    } finally {
      setPending((prev) => {
        const { [key]: _gone, ...rest } = prev;
        return rest;
      });
    }
  }

  async function press() {
    setBusy(true);
    setError(null);
    try {
      const result = await turnOn(settings!.publicKey);
      setPermission(readPermission());
      if (result.kind === "failed") setError(result.message);
      else if (result.settings) set(result.settings);
    } finally {
      setBusy(false);
    }
  }

  async function checkAgain() {
    setBusy(true);
    setError(null);
    try {
      const read = readPermission();
      setPermission(read);
      if (read) set(await api.patchPhone({ permission: read }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the permission.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    setTest(null);
    try {
      const result = await api.testPhonePush();
      setTest(result.ok ? { ok: true, text: "Test notification sent to this phone." } : { ok: false, text: result.message });
    } catch (err) {
      setTest({ ok: false, text: err instanceof Error ? err.message : "Could not send the test." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <>
      <Panel title="Notifications on this phone" className={className} tone={problem ? "warning" : "default"}>
        {problem ? (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        ) : null}
        {stage === "not-asked" ? (
          <>
            <p className={styles.line}>Off. {asker(kind)} asks you once, when you turn them on.</p>
            <div className={styles.actions}>
              <Button compact variant="primary" disabled={busy || Boolean(problem)} onClick={() => void press()}>
                Turn on notifications
              </Button>
            </div>
            {problem ? <p className={styles.note}>Turn on notifications: {problem}</p> : null}
          </>
        ) : null}
        {stage === "blocked" ? (
          <>
            <p className={styles.line}>{blockedFix(kind, window.location.origin)}</p>
            <div className={styles.actions}>
              <Button compact disabled={busy} onClick={() => void checkAgain()}>
                Check again
              </Button>
            </div>
          </>
        ) : null}
        {stage === "on" ? (
          <>
            <Switch
              label="Send notifications to this phone"
              checked={shown("enabled", settings.notify.enabled)}
              onChange={(v) => {
                void save("enabled", v, { enabled: v });
                if (!v) void closeStatusNotification();
              }}
            />
            <p className={styles.line}>✓ {asker(kind)} lets the hive notify this phone.</p>
          </>
        ) : null}
        {stage === "on" || problem ? (
          <div className={styles.actions}>
            <Button compact disabled={testing} onClick={() => void sendTest()}>
              Send a test notification
            </Button>
          </div>
        ) : null}
        {test ? (
          <p className={test.ok ? styles.ok : styles.error} role={test.ok ? "status" : "alert"}>
            {test.text}
          </p>
        ) : null}
        {stage === "on" ? (
          <>
            <p className={styles.note}>
              Notifications reach this phone through Google's push service, encrypted so Google can't read them, in the
              desktop's words.
            </p>
            <p className={styles.note}>
              While the hive's page is in front of you on your desktop and its Stay quiet is on, this phone stays quiet
              too, and gets what it held back once the page isn't in front, or after 5 minutes.
            </p>
          </>
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </Panel>
      <Choices settings={settings} on={on} shown={shown} save={save} className={className} projects={projects} />
    </>
  );
}

function Choices({
  settings,
  on,
  shown,
  save,
  className,
  projects,
}: {
  settings: PhoneSettings;
  on: boolean;
  shown: (key: string, stored: boolean) => boolean;
  save: (key: string, value: boolean, patch: PhoneNotifyPatch) => Promise<void>;
  className?: string;
  projects: ProjectSummary[];
}) {
  const { notify } = settings;
  return (
    <>
      <Panel title="What to notify about" className={className}>
        {NOTIFY_KINDS.map((kind) => (
          <Switch
            key={kind.id}
            label={kind.label}
            description={kind.description}
            disabled={!on}
            checked={shown(`kind:${kind.id}`, notify.kinds[kind.id])}
            onChange={(v) => void save(`kind:${kind.id}`, v, { kinds: { [kind.id]: v } })}
          />
        ))}
      </Panel>
      <Panel title="Projects" className={className}>
        {projects.map((project) => (
          <Switch
            key={project.id}
            label={
              <span className={styles.projectName}>
                <ProjectDot color={project.color} />
                {project.name}
              </span>
            }
            disabled={!on}
            checked={shown(`project:${project.id}`, notify.projects[project.id] ?? true)}
            onChange={(v) => void save(`project:${project.id}`, v, { projects: { [project.id]: v } })}
          />
        ))}
        {projects.length === 0 ? <p className={styles.note}>No projects yet.</p> : null}
      </Panel>
      <Panel title="In the notification shade" className={className}>
        <Switch
          label="Keep the hive's state in the shade"
          disabled={!on}
          checked={shown("status", notify.status)}
          onChange={(v) => {
            void save("status", v, { status: v });
            if (!v) void closeStatusNotification();
          }}
        />
      </Panel>
    </>
  );
}
