import { useId, useRef, useState, type ReactNode } from "react";
import { NOTIFY_KINDS, type NotificationSettingsPatch, type NotifyTexts } from "@hive/shared";
import { api } from "../api/client";
import { ago } from "../components/ago";
import { notifyProblems } from "../components/notifyProblems";
import { useNotifySettings } from "../components/notifySettings";
import { PageColumns, PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { useRemote } from "../components/remote";
import { AutoModeSwitch } from "../components/AutoModeSwitch";
import { useNext } from "../components/next";
import { PhoneAppPanel } from "../components/settings/PhoneAppPanel";
import { PhoneNotifications } from "../components/settings/PhoneNotifications";
import { MorePages } from "../components/settings/MorePages";
import { NotifyFold } from "../components/settings/NotifyFold";
import { RemoteAccessPanel } from "../components/settings/RemoteAccessPanel";
import { SettingBlock, SettingRow, SettingRows } from "../components/settings/SettingRow";
import { SoundPicker } from "../components/settings/SoundPicker";
import { TextsPanel } from "../components/settings/TextsPanel";
import { useTextDrafts } from "../components/settings/useTextDrafts";
import { Button } from "../components/ui/Button";
import { Panel } from "../components/ui/Panel";
import { DESK_LAYOUTS, useDeskLayout, useRail } from "../components/deskLayout";
import { availableIconStyles, useIconStyle } from "../icons/iconStyle";
import { HOME_LAYOUTS, useHomeLayout } from "../components/homeLayout";
import { Segmented } from "../components/ui/Segmented";
import { useSideColumn } from "../components/sideColumn";
import { Switch } from "../components/ui/Switch";
import { CARD_MARKS, DENSITIES, PILL_STYLES, SKINS, STATE_MARKS, useTheme, type PillStyle, type ThemeChoice } from "../components/theme";
import styles from "./Settings.module.css";

const THEMES: { choice: ThemeChoice; label: string }[] = [
  { choice: "light", label: "Light" },
  { choice: "dark", label: "Dark" },
  { choice: "system", label: "Match system" },
];

/** The desktop's notification panels: whether notifications reach you, and what they tell you about. */
function DesktopNotifications() {
  const { settings, failed, reload, set } = useNotifySettings();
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
    // The stream loads them again once the hive answers, so this line goes by itself.
    body = failed ? (
      <p className={styles.error} role="alert">Couldn&apos;t load the settings.</p>
    ) : (
      <p className={styles.empty}>Loading the settings…</p>
    );
  } else {
    const { notifications: n, status } = settings;
    const problems = notifyProblems(status);
    const off = !n.enabled;
    const shown = (key: string, stored: boolean) => (pending[key] as boolean | undefined) ?? stored;
    const kindsOn = NOTIFY_KINDS.filter((kind) => n.kinds[kind.id]).length;
    const kindsSummary =
      kindsOn === NOTIFY_KINDS.length ? `All ${kindsOn} on` : kindsOn === 0 ? "All off" : `${kindsOn} of ${NOTIFY_KINDS.length} on`;
    const defaultSound = status.platform === "windows" ? "Windows default" : status.platform === "macos" ? "macOS default" : "Default";
    const soundName = n.sound === "none" ? "No sound" : n.sound === "default" ? defaultSound : n.sound;
    const soundSummary = [soundName, n.quietInFront ? "quiet while the hive is in front of you" : null].filter(Boolean).join(" · ");
    const textsSummary = [draft.title, draft.subtitle, draft.message].filter((text) => text !== "").join(" · ");
    body = (
      <>
        <Panel title="Notifications" className={styles.rowsPanel}>
          <SettingRows>
            <SettingBlock>
              <Switch
                setting
                label="Send notifications"
                checked={shown("enabled", n.enabled)}
                onChange={(v) => void saveSetting("enabled", v, { enabled: v })}
              />
              {/* Always visible: whether a notification reaches you matters whatever the folds below say. */}
              <SettingRow>
                <div className={styles.reach} data-tone={problems.length > 0 ? "warning" : "default"}>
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
                </div>
              </SettingRow>
            </SettingBlock>
            <NotifyFold id="settings:notify-kinds" title="What to notify about" summary={kindsSummary} defaultOpen>
              {NOTIFY_KINDS.map((kind) => (
                <Switch
                  key={kind.id}
                  setting
                  label={kind.label}
                  description={kind.description}
                  disabled={off}
                  checked={shown(`kind:${kind.id}`, n.kinds[kind.id])}
                  onChange={(v) => void saveSetting(`kind:${kind.id}`, v, { kinds: { [kind.id]: v } })}
                />
              ))}
            </NotifyFold>
            <NotifyFold id="settings:notify-sound" title="Sound and quiet" summary={soundSummary}>
              <div className={styles.foldBody}>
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
                  setting
                  label="Stay quiet while the hive's page is in front of you"
                  description="Paired phones stay quiet too while it's in front of you here, and get what they held back once it isn't, or after 5 minutes."
                  // Never greyed: it holds paired phones' waits back whatever the desktop's own switches say
                  // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Delivering to phones).
                  checked={shown("quietInFront", n.quietInFront)}
                  onChange={(v) => void saveSetting("quietInFront", v, { quietInFront: v })}
                />
              </div>
            </NotifyFold>
            <NotifyFold id="settings:notify-texts" title="What a notification says" summary={textsSummary}>
              <TextsPanel
                platform={status.platform}
                saved={n.texts}
                draft={draft}
                setDraft={setDraft}
                // Never greyed: paired phones' notifications use these texts too, whatever the desktop's own switches say
                // (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Desktop Settings).
                // The fold unmounts this while it is closed; the drafts live here, so typed text stays.
                disabled={false}
                saving={"texts" in pending}
                onSave={() => {
                  const texts: NotifyTexts = { ...draft };
                  void save("texts", true, async () => set(await api.patchSettings({ texts })));
                }}
              />
            </NotifyFold>
          </SettingRows>
        </Panel>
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

/** A Look setting with one pick of a few: its name, a segmented control, and what the pick does. */
function PickRow<T extends string>({ name, picks, picked, onPick, hint, disabled = false, deskOnly }: {
  name: string;
  picks: readonly { id: T; label: string }[];
  picked: T;
  onPick: (id: T) => void;
  hint?: ReactNode;
  disabled?: boolean;
  deskOnly?: boolean;
}) {
  return (
    <SettingRow name={name} hint={hint} deskOnly={deskOnly}>
      <Segmented label={name} className={styles.picks}>
        {picks.map(({ id, label }) => (
          <Button key={id} aria-pressed={picked === id} disabled={disabled} onClick={() => onPick(id)}>
            {label}
          </Button>
        ))}
      </Segmented>
    </SettingRow>
  );
}

/**
 * Card state (docs/changelog/2026-12-05-card-state-marks-you-mix.md): a tick for each mark Home's mini tiles and
 * entries can show a card's state with, in any mix, and the pill's look beside Pill. One of the four state marks stays
 * ticked: its tick greys while it's the only one. Project mark says the project, so it never counts.
 */
function CardStateField() {
  const labelId = useId();
  const hintId = useId();
  const { cardMarks, setCardMarks, cardPill, setCardPill } = useTheme();
  const stateMarks = cardMarks.filter((mark) => STATE_MARKS.includes(mark));
  // You asked for a pill, so a pill style ticks Pill too. Unticking Pill keeps the style for next time.
  const pickPill = (style: PillStyle) => {
    setCardPill(style);
    if (!cardMarks.includes("pill")) setCardMarks([...cardMarks, "pill"]);
  };
  return (
    <SettingRow
      name="Card state"
      nameId={labelId}
      hintId={hintId}
      hint="Tick the marks that show a card's state on Home. Without Lit track, the track still shows the lane. One of Lit track, Icon by title, Rail and Pill stays ticked. The card page's track always shows the state."
    >
      <div role="group" aria-labelledby={labelId} className={styles.marks}>
        {CARD_MARKS.map(({ mark, label }) => {
          const ticked = cardMarks.includes(mark);
          const last = ticked && stateMarks.length === 1 && stateMarks[0] === mark;
          return (
            <div key={mark} className={styles.markRow}>
              <label className={styles.markTick}>
                <input
                  type="checkbox"
                  checked={ticked}
                  disabled={last}
                  aria-describedby={last ? hintId : undefined}
                  onChange={() => setCardMarks(ticked ? cardMarks.filter((m) => m !== mark) : [...cardMarks, mark])}
                />
                {label}
              </label>
              {mark === "pill" ? (
                <Segmented label="Pill style">
                  {PILL_STYLES.map((entry) => (
                    <Button key={entry.style} compact aria-pressed={cardPill === entry.style} onClick={() => pickPill(entry.style)}>
                      {entry.label}
                    </Button>
                  ))}
                </Segmented>
              ) : null}
            </div>
          );
        })}
      </div>
    </SettingRow>
  );
}

/**
 * Auto mode (docs/changelog/2026-12-12-up-next.md): one switch, saved in the hive, that lets Next start each idle
 * project's first idea by itself. The desktop's alone, as the notifications are. The Next page draws the same switch
 * (docs/specs/2026-12-12-next-on-its-own-page.md).
 */
function AutoModePanel() {
  const next = useNext();
  return (
    <Panel title="Auto mode" className={styles.rowsPanel}>
      <SettingRows>
        <SettingBlock>
          <AutoModeSwitch next={next} label="Start the next idea by itself" />
        </SettingBlock>
      </SettingRows>
    </Panel>
  );
}

/**
 * The Settings page behind the ☰ menu: how the hive looks, kept in this browser, then whether notifications reach
 * you, and what they tell you about. On a paired phone the notifications are the phone's own.
 */
export function Settings() {
  const { remote } = useRemote();
  const { choice, systemDark, system, setChoice, skin, setSkin, density, setDensity } = useTheme();
  const { layout, setLayout } = useHomeLayout();
  const desk = useDeskLayout();
  const icons = useIconStyle();
  // Rail or Workbench is picked, but this window is too narrow for the rail: the line under the pick says so.
  const railShows = useRail();
  // Workbench draws Home its own way, so List or One at a time changes nothing while it shows.
  const benchHasHome = desk.layout === "workbench" && railShows;
  // In a window with the room, the pages behind Settings and Auto mode stand in a side column, so Look starts the page.
  const side = useSideColumn() && !remote;
  return (
    <PageFrame width="reading">
      <PageHead title="Settings">
        <PageNote>
          {remote ? "How the hive looks, and this phone's notifications." : "How the hive looks, and notifications when a card needs you."}
        </PageNote>
      </PageHead>
      <PageColumns
        sideLabel="More pages, and Auto mode"
        side={
          side ? (
            <>
              <MorePages rows />
              <AutoModePanel />
            </>
          ) : null
        }
      >
      {side ? null : <MorePages />}
      {/* Needs nothing from the server, so it shows while the notification settings load or fail. What the hive wears
          comes first, then how its pages are laid out, then how a card shows its state. */}
      <Panel title="Look" className={styles.rowsPanel}>
        <SettingRows>
          <PickRow name="Skin" picks={SKINS.map((entry) => ({ id: entry.skin, label: entry.label }))} picked={skin} onPick={setSkin} />
          <PickRow
            name="Theme"
            picks={THEMES.map((theme) => ({ id: theme.choice, label: theme.label }))}
            picked={choice}
            onPick={setChoice}
            hint={
              choice === "system"
                ? `Follows ${system}, and switches when ${system} does. ${system === "your system" ? "Your system" : system} is ${systemDark ? "dark" : "light"} now.`
                : "Kept in this browser."
            }
          />
          {/* Only on a computer that has Pikaicons' styles (docs/changelog/2027-01-01-icon-style-choice.md). */}
          {availableIconStyles.length > 0 ? (
            <PickRow
              name="Icon style"
              picks={availableIconStyles.map((entry) => ({ id: entry.style, label: entry.label }))}
              picked={icons.style}
              onPick={icons.setStyle}
              hint={availableIconStyles.find((entry) => entry.style === icons.style)?.hint}
            />
          ) : null}
          <PickRow
            name="Density"
            picks={DENSITIES.map((entry) => ({ id: entry.density, label: entry.label }))}
            picked={density}
            onPick={setDensity}
            hint="Compact joins Home's cards into rows and tightens lists. What you read keeps its size."
          />
          {/* The desktop's own: a phone has one layout (docs/changelog/2027-01-01-three-desktop-layouts.md). */}
          <PickRow
            name="Layout"
            deskOnly
            picks={DESK_LAYOUTS.map((entry) => ({ id: entry.layout, label: entry.label }))}
            picked={desk.layout}
            onPick={desk.setLayout}
            hint={
              <>
                {DESK_LAYOUTS.find((entry) => entry.layout === desk.layout)?.hint}
                {desk.layout !== "tightened" && !railShows ? " It shows in a wider window: this one keeps the top bar." : null}
              </>
            }
          />
          <PickRow
            name="Home"
            picks={HOME_LAYOUTS.map((entry) => ({ id: entry.layout, label: entry.label }))}
            picked={layout}
            onPick={setLayout}
            disabled={benchHasHome}
            hint={
              <>
                {benchHasHome
                  ? "Workbench is Home's list with the picked card open beside it, so this pick waits for another layout."
                  : layout === "one"
                    ? "Each card fills the page, and the next one comes as you finish it. On a phone you swipe between them."
                    : "Every card that needs you, the quick ones first."}{" "}
                Kept in this browser, so your phone can have its own.
              </>
            }
          />
          <CardStateField />
        </SettingRows>
      </Panel>
      <RemoteAccessPanel className={remote ? styles.panel : styles.rowsPanel} />
      {remote || side ? null : <AutoModePanel />}
      {remote ? <PhoneAppPanel className={styles.panel} /> : null}
      {remote ? <PhoneNotifications className={styles.panel} /> : <DesktopNotifications />}
      </PageColumns>
    </PageFrame>
  );
}
