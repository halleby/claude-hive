// The notifier: a notification, on macOS or as a Windows toast, each time a card joins For you, or a project chat asks
// you something (docs/specs/2026-11-29-notifications-when-a-card-needs-you.md, The notifier;
// docs/specs/2026-12-02-notifications-on-windows.md). For you decides what notifies, in its own words; the hub's events
// only say when to look again. A wait is a card plus its waitingSince, or a chat's pending item. One notification per
// wait: what was waiting at startup is seeded as seen, a wait must last the settle delay, and a wait the switches or the
// page silence is never sent later. A wait carries the placeholders' values, and the saved templates and sound are read
// when it's sent (docs/specs/2026-11-30-notification-sounds-and-texts.md). Where the sender can withdraw (Windows), a
// shown notification leaves Notification Center once its wait ends.
import {
  fillNotification, LANES, NOTIFY_EXAMPLES, NOTIFY_KIND_OF, NOTIFY_KINDS, type HiveEvent, type NotifyKind, type NotifyStatus,
  type ChatItem, type NotifyValues, type PlaySoundResult, type SettingsResponse, type TestNotificationResult,
} from "@hive/shared";

import type { ProjectChats } from "../chats";
import { chatSummary } from "../chats/summary";
import type { HiveDb } from "../db";
import type { EventHub } from "../events";
import type { Hive } from "../hive";
import { statusText, type PhoneNotifier } from "./phones";
import type { Presence } from "./presence";
import { TerminalNotifierSender, type NotificationSender } from "./sender";
import {
  applyPatch, dropForeignOrigin, effectiveSound, readNotificationSettings, readPageOrigin, saveNotificationSettings,
  savePageOrigin,
} from "./settings";
import { MacSystemSounds, type SystemSounds } from "./sounds";
import { WindowsSounds, WindowsToastSender } from "./windows";
import { HttpError } from "../hive";

export { Presence } from "./presence";
export { PhoneNotifier, statusText, type PhoneWait } from "./phones";
export { TerminalNotifierSender, type NotificationSender, type Note } from "./sender";
export { MacSystemSounds, type SystemSounds } from "./sounds";
export { WindowsSounds, WindowsToastSender } from "./windows";

/**
 * The sender and the sounds for the system the hive runs on: Windows' toasts on Windows, terminal-notifier and the
 * macOS sounds elsewhere, which send nothing off macOS. `dbPath` names this hive's own toast group on Windows.
 */
export function platformNotifications(
  platform: NodeJS.Platform, dbPath: string,
): { sender: NotificationSender; sounds: SystemSounds } {
  if (platform === "win32") return { sender: new WindowsToastSender({ dbPath }), sounds: new WindowsSounds() };
  return { sender: new TerminalNotifierSender(), sounds: new MacSystemSounds() };
}

/**
 * The standing usage-limit notice: the hive-wide limit hold, as one wait. `key` is `limit:<type>@<resetsAt or
 * "unknown">`, so a new hit, or a new reset time, is a new wait (docs/specs/2026-11-30-turns-that-hit-the-plan-s-usage-limit.md).
 */
export interface LimitNotice {
  key: string;
  cardId: string;
  projectId: string;
  project: string;
  card: string;
  lane: string;
  what: string;
}

/**
 * A card that landed on main a short while ago, as one wait. `key` is `landed:<cardId>@<when it went to Done>`
 * (docs/changelog/2026-12-25-landed-on-main-notification.md).
 */
export interface LandedNotice {
  key: string;
  cardId: string;
  projectId: string;
  project: string;
  card: string;
  what: string;
}

export interface NotifierDeps {
  hive: Pick<Hive, "forYou">;
  chats: Pick<ProjectChats, "isDeleting">;
  db: HiveDb;
  hub: EventHub;
  sender: NotificationSender;
  /** The system's sounds: the names a notification can play, and playing one. */
  sounds: SystemSounds;
  presence: Presence;
  /** This run's ports, localOnly's list: a saved page origin on another port is dropped at startup. */
  ports: number[];
  /** The hive's own port: links use it until a page has reported its origin. */
  hivePort: number;
  /** The limit hold's notice, null while no hold stands. Its changes come with usage.updated. */
  limit?: { notice(): LimitNotice | null };
  /** The cards that landed lately, none of them on Home. A landing's card.updated is what brings a check. */
  landed?: { notices(): LandedNotice[] };
  /**
   * Paired phones (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Delivering to phones): each wait
   * goes to them too, gated by their own switches and the desktop's Stay quiet only, and each check gives them the
   * status. Without it, the desktop's notifications are as they were.
   */
  phones?: PhoneNotifier;
  /** How long a wait must last before it notifies. */
  settleMs?: number;
  log?: (message: string) => void;
}

/**
 * The events that never change For you or a chat's question: streaming text, passing lines, the settings, and a
 * session's transcript growing (docs/specs/2026-11-29-see-a-card-s-full-session-feed.md), which comes many times a turn.
 */
const QUIET_EVENTS = new Set<HiveEvent["type"]>([
  "chat.delta", "projectChat.delta", "chat.activity", "projectChat.activity", "settings.updated",
  "session.updated", "session.delta", "session.activity", "tokens.updated", "usage.history", "projects.reordered",
  // A plug-in or an unplug changes no wait (docs/specs/2026-12-14-phone-connection-status-in-the-header.md).
  "adb.updated",
]);

/** One wait, with what the templates' placeholders are filled with. */
interface Wait {
  /** `card:<id>@<since>`, `chat:<chatId>@<pendingId>`, `chat-reply:<chatId>@<repliedAt>`, or a notice's own key. */
  key: string;
  kind: NotifyKind;
  projectId: string;
  values: NotifyValues;
  /** The page to open, without the origin. */
  path: string;
  group: string;
}

/** The label Settings gives a kind's switch: what `{kind}` reads. */
const kindLabel = (kind: NotifyKind): string => NOTIFY_KINDS.find((k) => k.id === kind)?.label ?? "";

export class Notifier {
  /** Waits already notified, silenced or seeded at startup. */
  private seen = new Set<string>();
  /** Waits met but not yet old enough, with when they were first met. */
  private firstSeen = new Map<string, number>();
  /**
   * Waits whose notification may still be in Notification Center, with its group: each one sent, and each one seeded
   * at startup, since the last run may have left its toast. Withdrawn when the wait ends, where the sender can.
   */
  private shown = new Map<string, string>();
  private timer: NodeJS.Timeout | null = null;
  private unsubscribe: () => void;
  private unsubscribePresence: () => void;
  private lastStatus: string | null = null;
  private closed = false;

  constructor(private deps: NotifierDeps) {
    dropForeignOrigin(deps.db, deps.ports);
    const waits = this.current();
    for (const wait of waits) {
      this.seen.add(wait.key);
      this.shown.set(wait.key, wait.group);
    }
    // Clears the toasts of waits that ended while the hive was down, and the last run's test. It goes first in the
    // sender's queue, before any withdrawal or send.
    if (deps.sender.prune) {
      deps.sender.prune(waits.map((w) => w.group))
        .catch((error: unknown) => this.log(`Notifications: old notifications weren't cleared: ${(error as Error).message}`));
    }
    this.unsubscribe = deps.hub.subscribe((event) => {
      if (!QUIET_EVENTS.has(event.type)) this.schedule(this.settleMs);
    });
    // A phone's held waits go once no tab is in front any more, within the settle delay; a held wait's or a status's
    // timer asks for a check, since only a check knows what's current.
    this.unsubscribePresence = deps.presence.onLeftFront(() => this.schedule(this.settleMs));
    deps.phones?.onWake(() => this.schedule(0));
    // A wait that recovery after the restart creates is looked at even if no event follows.
    this.schedule(this.settleMs);
  }

  private get settleMs(): number {
    return this.deps.settleMs ?? 3000;
  }

  private log(message: string): void {
    (this.deps.log ?? console.log)(message);
  }

  close(): void {
    this.closed = true;
    this.unsubscribe();
    this.unsubscribePresence();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  // ---------- Settings (GET/PATCH /api/settings, POST /api/settings/test, POST /api/presence) ----------

  /**
   * The switches, and whether a notification can reach you: a page load (GET /api/settings) as the sender reads one,
   * which on Windows reuses a read under a minute old, and Check again (`?check=1`, `check`) afresh on every system.
   */
  async settings(options: { check?: boolean } = {}): Promise<SettingsResponse> {
    const status = await this.deps.sender.status({ fresh: options.check ? true : "page" });
    this.emitIfChanged(status);
    return this.response(status);
  }

  /**
   * Saves any subset of the switches, the sound and the texts; refuses anything else. It saves the stored settings,
   * never the effective sound, so a stored sound missing from the folder survives a patch of another setting. Always
   * sends settings.updated.
   */
  async patchSettings(patch: unknown): Promise<SettingsResponse> {
    const next = applyPatch(readNotificationSettings(this.deps.db), patch, this.deps.sounds.list());
    saveNotificationSettings(this.deps.db, next);
    // Stay quiet switched off lets the phones' held waits go, within the settle delay.
    if (this.deps.phones) this.schedule(this.settleMs);
    const status = await this.deps.sender.status({ fresh: false });
    this.lastStatus = JSON.stringify(status);
    const response = this.response(status);
    this.deps.hub.emit({ type: "settings.updated", settings: response });
    return response;
  }

  /**
   * Sends a test notification that opens Settings, whatever the switches say, and answers with its outcome. It reads
   * as the card example under What a notification says: the saved texts filled with its values, and the saved sound.
   * It reads the status afresh first, so an install or uninstall since the page loaded counts: the send itself would
   * reuse a look up to a minute old. On Windows, while Windows has notifications off for Claude Hive or for every app,
   * it sends nothing and says so; with Do not disturb on, it sends and says Windows kept the toast quiet.
   */
  async test(): Promise<TestNotificationResult> {
    const settings = readNotificationSettings(this.deps.db);
    const status = await this.deps.sender.status({ fresh: true });
    const setting = status.platform === "windows" ? status.windows?.setting : undefined;
    if (setting === "off-for-app" || setting === "off-for-every-app") {
      this.emitIfChanged(status);
      const who = setting === "off-for-app" ? "Claude Hive" : "every app";
      return { ok: false, message: `The test didn't show: Windows has notifications turned off for ${who}.` };
    }
    const result = await this.deps.sender.send({
      ...fillNotification(settings.texts, NOTIFY_EXAMPLES[0]!.values),
      open: `${this.origin()}/settings`,
      group: "hive-test",
      sound: effectiveSound(settings.sound, this.deps.sounds.list()),
    });
    this.emitIfChanged(await this.deps.sender.status({ fresh: false }));
    if (result.ok && status.windows?.doNotDisturb === true) return { ok: true, doNotDisturb: true };
    return result;
  }

  /**
   * Plays a system sound on the machine the hive runs on (POST /api/settings/sound), whatever the switches say: it's
   * not a notification. Only what the sounds call playable: a listed name, and Windows default on Windows. macOS
   * default has no file, and None is silence.
   */
  async playSound(body: unknown): Promise<PlaySoundResult> {
    const sound = (body as { sound?: unknown } | null)?.sound;
    if (typeof sound !== "string") throw new HttpError(400, "Send { sound } with the name of a system sound.");
    if (this.deps.sounds.platform === "other") return { ok: false, message: "Sounds need macOS or Windows." };
    if (!this.deps.sounds.playable(sound)) throw new HttpError(400, `There's no system sound called ${sound} to play.`);
    return this.deps.sounds.play(sound);
  }

  /** The page's report: whether the tab is in front, and its origin, saved when it changed. */
  reportPresence(tab: string, inFront: boolean, origin: string | undefined): void {
    this.deps.presence.report(tab, inFront);
    savePageOrigin(this.deps.db, origin);
  }

  /** The settings with the sound that will actually play, so Settings picks that tile, and the sounds to pick from. */
  private response(status: NotifyStatus): SettingsResponse {
    const stored = readNotificationSettings(this.deps.db);
    const sounds = this.deps.sounds.list();
    return { notifications: { ...stored, sound: effectiveSound(stored.sound, sounds) }, status, sounds };
  }

  /** settings.updated, with the whole response, whenever the status differs from the last one sent. */
  private emitIfChanged(status: NotifyStatus): void {
    const key = JSON.stringify(status);
    if (key === this.lastStatus) return;
    this.lastStatus = key;
    this.deps.hub.emit({ type: "settings.updated", settings: this.response(status) });
  }

  private origin(): string {
    return readPageOrigin(this.deps.db) ?? `http://127.0.0.1:${this.deps.hivePort}`;
  }

  // ---------- Watching For you and the chats ----------

  /** One check, unless one is already scheduled: every scheduled delay is at most the settle delay. */
  private schedule(delay: number): void {
    if (this.timer || this.closed) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.check();
    }, Math.max(0, delay));
  }

  /**
   * Every wait now: For you's entries, the limit's notice, each card that landed lately, each chat's open question, and
   * each chat's reply you haven't seen.
   */
  private current(forYou = this.deps.hive.forYou()): Wait[] {
    const waits: Wait[] = forYou.items.map((item) => ({
      key: `card:${item.card.id}@${item.since}`,
      kind: NOTIFY_KIND_OF[item.kind],
      projectId: item.card.projectId,
      values: {
        project: item.projectName,
        card: item.card.title,
        what: item.text,
        lane: LANES.find((l) => l.id === item.card.lane)?.name ?? "",
        kind: kindLabel(NOTIFY_KIND_OF[item.kind]),
      },
      path: `/cards/${encodeURIComponent(item.card.id)}`,
      group: `hive-${item.card.id}`,
    }));
    const notice = this.deps.limit?.notice();
    if (notice) {
      waits.push({
        key: notice.key,
        kind: "usage-limit",
        projectId: notice.projectId,
        values: { project: notice.project, card: notice.card, what: notice.what, lane: notice.lane, kind: kindLabel("usage-limit") },
        path: `/cards/${encodeURIComponent(notice.cardId)}`,
        group: "hive-usage-limit",
      });
    }
    // The card's own group, so it replaces a "Land on main" notification that still shows.
    for (const landed of this.deps.landed?.notices() ?? []) {
      waits.push({
        key: landed.key,
        kind: "landed",
        projectId: landed.projectId,
        values: {
          project: landed.project,
          card: landed.card,
          what: landed.what,
          lane: LANES.find((l) => l.id === "done")?.name ?? "",
          kind: kindLabel("landed"),
        },
        path: `/cards/${encodeURIComponent(landed.cardId)}`,
        group: `hive-${landed.cardId}`,
      });
    }
    const projects = new Map(this.deps.db.listProjects().map((p) => [p.id, p.name]));
    // Home's own list, so Home, its count and the notification agree
    // (docs/changelog/2026-12-23-waiting-chats-on-home.md).
    for (const { chat, projectName, text, pending } of forYou.chats ?? []) {
      waits.push({
        key: `chat:${chat.id}@${pending.id}`,
        kind: "chat-questions",
        projectId: chat.projectId,
        values: {
          project: projectName,
          card: `Chat: ${chat.title}`,
          what: text,
          lane: "",
          kind: kindLabel("chat-questions"),
        },
        path: `/projects/${encodeURIComponent(chat.projectId)}/chat/${encodeURIComponent(chat.id)}`,
        group: `hive-${chat.id}`,
      });
    }
    // A reply you haven't had in view since it ended (docs/changelog/2026-12-12-project-chat-unread-replies.md): one
    // wait per reply, under Your turn in a chat, withdrawn once you look.
    for (const chat of this.deps.db.listChats()) {
      if (!chatSummary(chat).unread || this.deps.chats.isDeleting(chat.id)) continue;
      waits.push({
        key: `chat-reply:${chat.id}@${chat.repliedAt}`,
        kind: "your-turn",
        projectId: chat.projectId,
        values: {
          project: projects.get(chat.projectId) ?? "",
          card: `Chat: ${chat.title}`,
          // Only the chat's newest lines: every check builds this, and a long chat's whole transcript isn't needed.
          what: replyLine(this.deps.db.recentChatItems(chat.id, REPLY_LOOKBACK)),
          lane: "",
          kind: kindLabel("your-turn"),
        },
        path: `/projects/${encodeURIComponent(chat.projectId)}/chat/${encodeURIComponent(chat.id)}`,
        group: `hive-${chat.id}`,
      });
    }
    return waits;
  }

  private async check(): Promise<void> {
    if (this.closed) return;
    try {
      const now = Date.now();
      const forYou = this.deps.hive.forYou();
      const waits = this.current(forYou);
      const keys = new Set(waits.map((w) => w.key));
      // A wait that ended is forgotten, so a later one with a new key is new.
      for (const key of [...this.firstSeen.keys()]) if (!keys.has(key)) this.firstSeen.delete(key);
      // A landing's key stays: a landed card that comes back from the bin has the same one, and landed only once.
      for (const key of [...this.seen]) if (!keys.has(key) && !key.startsWith("landed:")) this.seen.delete(key);
      // Its notification is withdrawn, asked before this check's sends, so the sender's queue runs it first.
      this.withdrawEnded(keys);
      const ready: Wait[] = [];
      let soonest: number | null = null;
      for (const wait of waits) {
        if (this.seen.has(wait.key)) continue;
        const first = this.firstSeen.get(wait.key);
        const left = first === undefined ? this.settleMs : this.settleMs - (now - first);
        if (first === undefined) this.firstSeen.set(wait.key, now);
        if (left > 0) {
          soonest = soonest === null ? left : Math.min(soonest, left);
          continue;
        }
        // Seen from here on, whether it's sent or silenced.
        this.firstSeen.delete(wait.key);
        this.seen.add(wait.key);
        ready.push(wait);
      }
      if (soonest !== null) this.schedule(soonest);
      const phones = this.deps.phones;
      if (phones) {
        // The phones' pushes go first and run on their own, so they never wait for the desktop's send. The ready
        // waits carry the status, so it isn't sent again on its own.
        const settings = readNotificationSettings(this.deps.db);
        const quiet = settings.quietInFront && this.deps.presence.anyInFront();
        const status = this.statusLine(forYou.items.map((item) => item.card.id), forYou.chats?.length ?? 0);
        phones.check({ keys, quiet, status, ready });
      }
      for (const wait of ready) await this.deliver(wait);
    } catch (error) {
      this.log(`Notifications: a check failed: ${(error as Error).message}`);
    }
  }

  /**
   * The phones' status line (The status notification): Home's count, project chats that ask included, as needs you, and
   * the cards outside Ideas and Done with no Home entry as working, across every project.
   */
  private statusLine(waitingCards: string[], waitingChats: number): string {
    const waiting = new Set(waitingCards);
    // A paused card is neither: it runs nothing and asks nothing (docs/specs/2026-12-04-pause-a-card.md).
    const working = this.deps.db.listCards()
      .filter((c) => c.lane !== "ideas" && c.lane !== "done" && !c.paused && !waiting.has(c.id));
    return statusText(working.length, waitingCards.length + waitingChats);
  }

  /**
   * The desktop's gate, read now, then the send, with the templates and sound saved now: a save during the settle
   * delay applies. A wait the gate stops is silenced for good on the desktop; the phones have their own gate.
   */
  private async deliver(wait: Wait): Promise<void> {
    const settings = readNotificationSettings(this.deps.db);
    const silenced = (why: string) => this.log(`Notification for "${wait.values.card}" not sent: ${why}.`);
    if (!settings.enabled) return silenced("notifications are off");
    if (!settings.kinds[wait.kind]) return silenced(`${wait.kind} is off`);
    if (settings.quietInFront && this.deps.presence.anyInFront()) return silenced("the hive's page is in front");
    const status = await this.deps.sender.status({ fresh: false });
    this.emitIfChanged(status);
    if (!status.canSend) return silenced("notifications can't be sent here");
    const result = await this.deps.sender.send({
      ...fillNotification(settings.texts, wait.values),
      open: `${this.origin()}${wait.path}`,
      group: wait.group,
      sound: effectiveSound(settings.sound, this.deps.sounds.list()),
    });
    if (result.ok) {
      // A wait that ended while it was being sent is withdrawn at once: the check that saw it end didn't know of it.
      if (this.seen.has(wait.key)) this.shown.set(wait.key, wait.group);
      else this.withdraw(wait.group);
    }
    this.emitIfChanged(await this.deps.sender.status({ fresh: false }));
  }

  /**
   * Forgets each shown wait that ended, and withdraws its notification, unless a shown wait that's still current carries
   * the same group: that one's newer notification replaced it, and would go with it.
   */
  private withdrawEnded(current: Set<string>): void {
    const ended = new Set<string>();
    for (const [key, group] of [...this.shown]) {
      if (current.has(key)) continue;
      this.shown.delete(key);
      ended.add(group);
    }
    for (const group of ended) {
      const replaced = [...this.shown].some(([key, g]) => g === group && current.has(key));
      if (!replaced) this.withdraw(group);
    }
  }

  private withdraw(group: string): void {
    if (!this.deps.sender.withdraw) return;
    this.deps.sender.withdraw(group)
      .catch((error: unknown) => this.log(`Notifications: ${group} wasn't withdrawn: ${(error as Error).message}`));
  }
}

/** How many of a chat's newest lines `replyLine` looks through for its last reply. */
const REPLY_LOOKBACK = 20;

/** A Markdown line as plain words: its heading, quote and list marks off the front, and bold or code marks out. */
function plainLine(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)*/, "")
    .replace(/\*\*|__|`/g, "")
    .trim();
}

/**
 * What an unread reply says, as a notification's `what`: the first line of the chat's last reply ("Replied: …"), or of
 * its error line when the turn failed ("Failed: …"), so a crash never reads as an answer.
 */
export function replyLine(items: readonly ChatItem[]): string {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!;
    const text = item.kind === "error" ? item.message : item.kind === "message" && item.from === "project-chat" ? item.text : null;
    if (text === null) continue;
    const line = text.split(/\r?\n/).map(plainLine).find((l) => l.length > 0) ?? "";
    if (!line) continue;
    return `${item.kind === "error" ? "Failed" : "Replied"}: ${line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line}`;
  }
  return "Replied.";
}
