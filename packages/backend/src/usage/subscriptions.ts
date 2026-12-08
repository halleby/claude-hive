// Every subscription's last known usage (docs/specs/2026-12-07-take-in-martin-s-11-newest-commits.md, Usage per
// subscription): the windows of the last `ok` read made while each subscription was signed in, with its name, plan and
// when it was read. A handful of entries, kept in the `usageSubscriptions` setting like the limit hold's `usageLimit`,
// keyed by the subscription's `id`, read once when the store is built and written whole on each change. Only the Usage
// page shows them, always with their age. Never an email: the entries hold a name, a plan and windows.
import type { SubscriptionUsage, UsageAccount, UsageWindow } from "@hive/shared";
import type { HiveDb } from "../db";

/** The setting the subscriptions live in. */
export const SUBSCRIPTIONS_SETTING = "usageSubscriptions";

/** One stored subscription, keyed by its id in the setting's record. */
interface Entry {
  name: string;
  plan: string | null;
  windows: UsageWindow[];
  /** ISO. */
  readAt: string;
}

const nullableText = (v: unknown): v is string | null => v === null || typeof v === "string";

function isWindow(v: unknown): v is UsageWindow {
  if (!v || typeof v !== "object") return false;
  const w = v as Record<string, unknown>;
  return (
    typeof w.kind === "string" &&
    typeof w.label === "string" &&
    typeof w.percent === "number" &&
    nullableText(w.resetsAt) &&
    typeof w.severity === "string"
  );
}

function isEntry(v: unknown): v is Entry {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.name === "string" &&
    !!e.name.trim() &&
    nullableText(e.plan) &&
    typeof e.readAt === "string" &&
    Array.isArray(e.windows) &&
    e.windows.every(isWindow)
  );
}

export class SubscriptionStore {
  private entries = new Map<string, Entry>();

  constructor(private readonly db: HiveDb) {
    // A damaged row never breaks the service: entries that aren't the right shape are dropped.
    const stored = db.getSetting<unknown>(SUBSCRIPTIONS_SETTING);
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      for (const [id, entry] of Object.entries(stored)) {
        if (id.trim() && isEntry(entry)) {
          this.entries.set(id, { name: entry.name, plan: entry.plan, windows: entry.windows, readAt: entry.readAt });
        }
      }
    }
  }

  /** The subscription's last known usage, or undefined when none is stored. */
  get(id: string): SubscriptionUsage | undefined {
    const entry = this.entries.get(id);
    return entry && { id, ...entry };
  }

  /** Keep an `ok` read's windows under its id; each read refreshes the name and plan too. */
  put(account: UsageAccount, windows: UsageWindow[], readAt: string): void {
    this.entries.set(account.id, { name: account.name, plan: account.plan, windows, readAt });
    this.save();
  }

  /** Drop a subscription; false when none was stored under that id. */
  forget(id: string): boolean {
    if (!this.entries.delete(id)) return false;
    this.save();
    return true;
  }

  /** Every stored subscription, sorted by name, so one keeps its place when you switch. */
  list(): SubscriptionUsage[] {
    return [...this.entries.keys()]
      .map((id) => ({ id, ...this.entries.get(id)! }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  private save(): void {
    this.db.setSetting(SUBSCRIPTIONS_SETTING, Object.fromEntries(this.entries));
  }
}
