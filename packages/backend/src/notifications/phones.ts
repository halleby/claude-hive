// Notifications on paired phones (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, Delivering to
// phones; The status notification): each wait the Notifier delivers goes to every phone whose own switches allow it,
// through Web Push; a wait the desktop's Stay quiet stops is held back for the phone and sent once no tab is in front,
// or after 5 minutes; and a silent status line in the shade follows Home's count. What a paired phone reads and sets
// through /api/phone is here too.
import {
  fillNotification, NOTIFY_EXAMPLES, PHONE_STATUS_TAG, type NotifyKind, type NotifyValues, type PhonePushPayload,
  type PhoneSettings, type TestNotificationResult,
} from "@hive/shared";
import type { HiveDb, PhonePush, PhoneRow } from "../db";
import type { EventHub } from "../events";
import { HttpError } from "../hive";
import { applyPhoneNotifyPatch, phoneAllows, readPhoneNotify } from "./phoneNotify";
import { readNotificationSettings } from "./settings";
import { isAllowedEndpoint, validPushKeys, WebPush, type PushFetch, type PushKeyState, type PushResult } from "./webPush";

/** A wait as the Notifier hands it over: its key, kind, project, the placeholders' values, its page and its group. */
export interface PhoneWait {
  key: string;
  kind: NotifyKind;
  projectId: string;
  values: NotifyValues;
  /** The page a tap opens, without the origin. */
  path: string;
  /** The notification's tag: a newer one for the same card replaces it. */
  group: string;
}

/** A wait Stay quiet holds back goes out after this long, even with the page still in front. */
export const HOLD_MS = 5 * 60_000;
/** At most one status-only push every 30 s to a phone. */
export const STATUS_GAP_MS = 30_000;
/** The last status a phone gets when it's signed out, so the shade doesn't keep an old count for good. */
export const SIGNED_OUT_STATUS = "Signed out on your desktop";
/** The last status a phone gets when it wasn't used for 90 days. */
export const EXPIRED_STATUS = "Not used for 90 days: pair it again";
export const NOT_A_PHONE = "Only a paired phone has these.";
export const OFF_ALLOWLIST = "That push service isn't one the hive sends to.";

/** The status line's words: "Idle", "2 working", "1 needs you", "2 need you" or "2 working · 1 needs you". */
export function statusText(working: number, needsYou: number): string {
  const parts: string[] = [];
  if (working > 0) parts.push(`${working} working`);
  if (needsYou > 0) parts.push(`${needsYou} ${needsYou === 1 ? "needs" : "need"} you`);
  return parts.length ? parts.join(" · ") : "Idle";
}

export interface PhoneNotifierDeps {
  db: HiveDb;
  hub: EventHub;
  /** The hive's VAPID key pair, or why phones' notifications are off. */
  keys: PushKeyState;
  /** The push services' fetch; tests give a fake. */
  fetch?: PushFetch;
  now?: () => number;
  /** How long a status text must hold before it goes out: the Notifier's settle delay. */
  settleMs?: number;
  /** Test seams: the 5 minutes a held wait waits at most, and the 30 s between status-only pushes. */
  holdMs?: number;
  statusGapMs?: number;
  log?: (message: string) => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export class PhoneNotifier {
  private readonly push: WebPush | null;
  /** Per phone, the waits Stay quiet holds back, with when each was first held. In memory: a restart forgets them. */
  private held = new Map<string, Map<string, { wait: PhoneWait; since: number }>>();
  /** Per phone, the status text it was last sent, alone or with a wait. Empty at each start. */
  private statusSent = new Map<string, string>();
  /** Per phone, when its last status-only push went. */
  private statusPushedAt = new Map<string, number>();
  /** The status now, and since when it has read so. */
  private status: { text: string; since: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = new Set<Promise<void>>();
  private wake: () => void = () => {};
  private closed = false;

  constructor(private readonly deps: PhoneNotifierDeps) {
    this.push = deps.keys.keys ? new WebPush({ keys: deps.keys.keys, fetch: deps.fetch, now: deps.now }) : null;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private get settleMs(): number {
    return this.deps.settleMs ?? 3000;
  }

  private get holdMs(): number {
    return this.deps.holdMs ?? HOLD_MS;
  }

  private get statusGapMs(): number {
    return this.deps.statusGapMs ?? STATUS_GAP_MS;
  }

  private log(message: string): void {
    (this.deps.log ?? console.log)(message);
  }

  /** The Notifier's check: what a held wait's or a status's timer asks for, since only a check knows what's current. */
  onWake(listener: () => void): void {
    this.wake = listener;
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Every push under way has settled: for tests. */
  async idle(): Promise<void> {
    while (this.inFlight.size) await Promise.all([...this.inFlight]);
  }

  // ---------- /api/phone (The phone's row and routes) ----------

  /** The phone's row, read again: a phone signed out since the guard let the request through is gone. */
  private row(id: string): PhoneRow {
    const phone = this.deps.db.phone(id);
    if (!phone) throw new HttpError(404, NOT_A_PHONE);
    return phone;
  }

  /** GET /api/phone. */
  settings(id: string): PhoneSettings {
    const phone = this.row(id);
    return {
      publicKey: this.deps.keys.keys?.publicKey ?? "",
      subscribed: phone.push !== undefined,
      notify: readPhoneNotify(phone.notify),
      problem: this.deps.keys.problem ?? phone.pushError ?? null,
    };
  }

  /**
   * PATCH /api/phone `{ notify?, app?, permission? }`: only this phone's row. Anything else is a 400, as Settings'
   * own patch refuses it. Tells the pages only when something changed.
   */
  patch(id: string, body: unknown): PhoneSettings {
    const phone = this.row(id);
    if (!isRecord(body)) throw new HttpError(400, "Send the phone's settings as an object.");
    for (const key of Object.keys(body)) {
      if (key !== "notify" && key !== "app" && key !== "permission") throw new HttpError(400, `Unknown phone setting: ${key}.`);
    }
    const { notify, app, permission } = body;
    if (app !== undefined && app !== "installed" && app !== "shortcut" && app !== "browser") {
      throw new HttpError(400, "app must be installed, shortcut or browser.");
    }
    if (permission !== undefined && permission !== "default" && permission !== "granted" && permission !== "denied") {
      throw new HttpError(400, "permission must be default, granted or denied.");
    }
    const nextNotify = notify === undefined
      ? undefined
      : applyPhoneNotifyPatch(phone.notify, notify, new Set(this.deps.db.listProjects().map((p) => p.id)));
    let changed = false;
    if (nextNotify && JSON.stringify(nextNotify) !== JSON.stringify(phone.notify ?? {})) {
      const before = readPhoneNotify(phone.notify);
      const after = readPhoneNotify(nextNotify);
      this.deps.db.setPhoneNotify(id, nextNotify);
      // A line switched back on gets the status again, once.
      if (after.enabled && after.status && !(before.enabled && before.status)) this.forgetStatus(id);
      changed = JSON.stringify(before) !== JSON.stringify(after);
    }
    if ((app !== undefined && app !== phone.app) || (permission !== undefined && permission !== phone.permission)) {
      this.deps.db.setPhoneReport(id, {
        ...(app !== undefined ? { app } : {}), ...(permission !== undefined ? { permission } : {}),
      });
      changed = true;
    }
    if (changed) this.changed();
    return this.settings(id);
  }

  /**
   * PUT /api/phone/push: the subscription a phone's browser made. Refused off the allowlist, and for keys that aren't
   * a P-256 point and a 16-byte secret. A new subscription starts with no refused push, and gets the status again.
   */
  subscribe(id: string, body: unknown): PhoneSettings {
    const phone = this.row(id);
    if (!isRecord(body)) throw new HttpError(400, "Send the push subscription.");
    if (!isAllowedEndpoint(body.endpoint)) throw new HttpError(400, OFF_ALLOWLIST);
    const keys = body.keys;
    if (!isRecord(keys) || !validPushKeys(keys.p256dh, keys.auth)) {
      throw new HttpError(400, "That subscription's keys aren't ones the hive can use.");
    }
    const push: PhonePush = { endpoint: body.endpoint, p256dh: keys.p256dh as string, auth: keys.auth as string };
    const same = JSON.stringify(push) === JSON.stringify(phone.push ?? null);
    if (!same || phone.pushError !== undefined) {
      this.deps.db.setPhonePush(id, push);
      this.deps.db.setPhonePushError(id, null);
      this.forgetStatus(id);
      this.changed();
    }
    return this.settings(id);
  }

  /** DELETE /api/phone/push: the hive forgets the phone's subscription. */
  unsubscribe(id: string): PhoneSettings {
    const phone = this.row(id);
    if (phone.push !== undefined || phone.pushError !== undefined) {
      this.deps.db.setPhonePush(id, null);
      this.deps.db.setPhonePushError(id, null);
      this.held.delete(id);
      this.forgetStatus(id);
      this.changed();
    }
    return this.settings(id);
  }

  /**
   * POST /api/phone/test: one push, the saved texts filled with the first example as the desktop's test, opening
   * Settings, whatever the switches say.
   */
  async test(id: string): Promise<TestNotificationResult> {
    const phone = this.row(id);
    if (!this.push) return { ok: false, message: this.deps.keys.problem ?? "The hive has no push key." };
    if (!phone.push) return { ok: false, message: "This phone hasn't turned notifications on." };
    const filled = fillNotification(readNotificationSettings(this.deps.db).texts, NOTIFY_EXAMPLES[0]!.values);
    const result = await this.track(this.send(phone, waitPayload(filled, "/settings", "hive-test"), { urgency: "high" }));
    if ("ok" in result) return { ok: true };
    if ("gone" in result) {
      return { ok: false, message: "The push service says this phone's subscription is gone. Turn notifications on again." };
    }
    return { ok: false, message: result.error };
  }

  // ---------- Delivering (called by the Notifier) ----------

  /**
   * One wait the Notifier delivers, after its settle delay. Each phone with a subscription whose own switches allow
   * its kind and project gets it now, or, while `quiet` (Stay quiet with the page in front), later. A phone whose
   * switches stop it never gets it.
   */
  deliver(wait: PhoneWait, options: { quiet: boolean }): void {
    if (!this.push || this.closed) return;
    this.deliverOne(wait, options.quiet, this.now());
    this.reschedule();
  }

  private deliverOne(wait: PhoneWait, quiet: boolean, now: number): void {
    for (const phone of this.deps.db.listPhones()) {
      if (!phone.push || !phoneAllows(readPhoneNotify(phone.notify), wait.kind)) continue;
      if (quiet) {
        const held = this.held.get(phone.id) ?? new Map();
        held.set(wait.key, { wait, since: now });
        this.held.set(phone.id, held);
      } else {
        this.sendWait(phone, wait);
      }
    }
    this.reschedule();
  }

  /**
   * Every Notifier check: the status as it now reads, which waits are still current, whether Stay quiet holds, and the
   * waits that have just settled (`ready`). Held waits that ended are dropped; the rest go once quiet no longer holds,
   * or after 5 minutes. The ready waits go next, each carrying the status. Last, a status that has held for the settle
   * delay goes to each phone with the line on that doesn't have it yet, at most once every 30 s.
   */
  check(current: { keys: ReadonlySet<string>; quiet: boolean; status: string; ready?: readonly PhoneWait[] }): void {
    if (!this.push || this.closed) return;
    const now = this.now();
    if (this.status?.text !== current.status) this.status = { text: current.status, since: now };
    for (const [phoneId, waits] of [...this.held]) {
      for (const [key, { wait, since }] of [...waits]) {
        if (!current.keys.has(key)) {
          waits.delete(key);
          continue;
        }
        if (current.quiet && now - since < this.holdMs) continue;
        waits.delete(key);
        // The phone's row and switches, read again at send time: a phone signed out meanwhile gets nothing.
        const phone = this.deps.db.phone(phoneId);
        if (phone?.push && phoneAllows(readPhoneNotify(phone.notify), wait.kind)) this.sendWait(phone, wait);
      }
      if (waits.size === 0) this.held.delete(phoneId);
    }
    for (const wait of current.ready ?? []) this.deliverOne(wait, current.quiet, now);
    for (const phone of this.deps.db.listPhones()) {
      if (!phone.push || !this.showsStatus(phone)) continue;
      const due = this.statusDue(phone.id);
      if (due !== null && due <= now) this.sendStatus(phone, current.status);
    }
    this.reschedule();
  }

  /**
   * The rows Remote access is about to delete (Sign out, Sign out all phones, Remote access off): each phone with the line on
   * gets one last status, then the hive forgets everything it held for them.
   */
  signedOut(rows: PhoneRow[]): void {
    this.letGo(rows, SIGNED_OUT_STATUS);
  }

  /**
   * Phones that weren't used for 90 days (docs/changelog/2026-12-23-unused-phones-expire.md): one last status, then the
   * hive drops their push subscription. The rows stay, for Settings to list as expired.
   */
  expired(rows: PhoneRow[]): void {
    this.letGo(rows, EXPIRED_STATUS);
    for (const { id } of rows) {
      this.deps.db.setPhonePush(id, null);
      this.deps.db.setPhonePushError(id, null);
    }
  }

  private letGo(rows: PhoneRow[], lastStatus: string): void {
    for (const phone of rows) {
      if (this.push && !this.closed && phone.push && this.showsStatus(phone)) {
        void this.track(this.send(phone, { type: "status", status: lastStatus }, {
          urgency: "normal", topic: PHONE_STATUS_TAG,
        }));
      }
      this.held.delete(phone.id);
      this.forgetStatus(phone.id);
    }
    this.reschedule();
  }

  /** The phone keeps the hive's state in the shade: notifications on, and the line on. */
  private showsStatus(phone: PhoneRow): boolean {
    const notify = readPhoneNotify(phone.notify);
    return notify.enabled && notify.status;
  }

  /** When the current status is due for this phone, or null when it already has it. */
  private statusDue(phoneId: string): number | null {
    if (!this.status || this.statusSent.get(phoneId) === this.status.text) return null;
    const pushedAt = this.statusPushedAt.get(phoneId);
    return Math.max(this.status.since + this.settleMs, pushedAt === undefined ? -Infinity : pushedAt + this.statusGapMs);
  }

  private forgetStatus(phoneId: string): void {
    this.statusSent.delete(phoneId);
    this.statusPushedAt.delete(phoneId);
  }

  private sendWait(phone: PhoneRow, wait: PhoneWait): void {
    const filled = fillNotification(readNotificationSettings(this.deps.db).texts, wait.values);
    const status = this.showsStatus(phone) && this.status ? this.status.text : undefined;
    if (status !== undefined) this.statusSent.set(phone.id, status);
    void this.track(this.send(phone, waitPayload(filled, wait.path, wait.group, status), { urgency: "high" }));
  }

  private sendStatus(phone: PhoneRow, text: string): void {
    this.statusSent.set(phone.id, text);
    this.statusPushedAt.set(phone.id, this.now());
    void this.track(this.send(phone, { type: "status", status: text }, { urgency: "normal", topic: PHONE_STATUS_TAG }));
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    const settled = promise.then(() => {}, () => {});
    this.inFlight.add(settled);
    void settled.then(() => this.inFlight.delete(settled));
    return promise;
  }

  /**
   * One push, and what its answer means for the row: gone clears the subscription, a refusal is kept as the phone's
   * problem, and a push that goes through clears it. A row deleted meanwhile changes nothing.
   */
  private async send(phone: PhoneRow, payload: PhonePushPayload, options: { urgency: "high" | "normal"; topic?: string }): Promise<PushResult> {
    const push = phone.push!;
    let result: PushResult;
    try {
      result = await this.push!.send(push, payload, options);
    } catch (error) {
      result = { error: `Couldn't send the notification: ${error instanceof Error ? error.message : String(error)}.` };
    }
    const latest = this.deps.db.phone(phone.id);
    if (!latest || latest.push?.endpoint !== push.endpoint) return result;
    if ("ok" in result) {
      if (latest.pushError !== undefined && this.deps.db.setPhonePushError(phone.id, null)) this.changed();
    } else if ("gone" in result) {
      this.log(`Phone notifications: ${phone.name}'s subscription is gone.`);
      if (this.deps.db.setPhonePush(phone.id, null)) {
        this.deps.db.setPhonePushError(phone.id, null);
        this.held.delete(phone.id);
        this.forgetStatus(phone.id);
        this.changed();
      }
    } else {
      this.log(`Phone notifications: ${phone.name}: ${result.error}`);
      if (latest.pushError !== result.error && this.deps.db.setPhonePushError(phone.id, result.error)) this.changed();
    }
    return result;
  }

  /** One timer, for the earliest held wait or status that falls due: it asks the Notifier for a check. */
  private reschedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.closed || !this.push) return;
    const now = this.now();
    let next: number | null = null;
    const consider = (at: number) => {
      next = next === null ? at : Math.min(next, at);
    };
    for (const waits of this.held.values()) for (const { since } of waits.values()) consider(since + this.holdMs);
    if (this.status) {
      for (const phone of this.deps.db.listPhones()) {
        if (!phone.push || !this.showsStatus(phone)) continue;
        const due = this.statusDue(phone.id);
        if (due !== null) consider(due);
      }
    }
    if (next === null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.wake();
      } catch (error) {
        this.log(`Phone notifications: a check failed: ${(error as Error).message}`);
      }
    }, Math.max(0, (next as number) - now));
    this.timer.unref?.();
  }

  private changed(): void {
    this.deps.hub.emit({ type: "remote.updated" });
  }
}

/** A wait's push: the filled title, and the subtitle and message on two lines, either left out when empty. */
function waitPayload(
  filled: { title: string; subtitle: string; message: string }, path: string, tag: string, status?: string,
): PhonePushPayload {
  const body = [filled.subtitle, filled.message].filter((line) => line !== "").join("\n");
  return {
    type: "wait", title: filled.title, ...(body ? { body } : {}), path, tag, ...(status !== undefined ? { status } : {}),
  };
}
