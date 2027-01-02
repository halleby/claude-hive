import { useRef, useState } from "react";
import { NavLink } from "react-router";
import { resetWords, type UsageInfo, type UsageWindow } from "@hive/shared";
import { api } from "../api/client";
import { Button } from "./ui/Button";
import { ago } from "./ago";
import { useUsage } from "./usage";
import { Icon } from "./ui/Icon";
import { UsageBar } from "./UsageBar";
import {
  clockResets,
  clockTime,
  countdownText,
  errorSentence,
  limitResetShort,
  resetShort,
  resetSinceRead,
  retryAt,
  retryText,
  useCountdownNow,
} from "./usageTime";
import styles from "./UsageMeter.module.css";

/** `line` is the desktop's header, `rows` ☰'s sheet on a phone, `stacked` the phone's header. */
export type UsageMeterLayout = "line" | "rows" | "stacked" | "rail";

type Limit = NonNullable<UsageInfo["limit"]>;

/** "Signed in to Ana (Max)": the subscription Claude Code is signed in to, the plan left out when it has none. */
function signedInText(usage: UsageInfo): string | null {
  const account = usage.account;
  if (!account) return null;
  return `Signed in to ${account.name}${account.plan ? ` (${account.plan})` : ""}`;
}

/**
 * The account the usage under it belongs to, over the meter in the rail's foot: "Ana · Max plan"
 * (docs/changelog/2027-01-02-quiet-projects-and-pages-beside-the-rail.md). Nothing while the hive has read none.
 */
export function UsageAccountLine() {
  const usage = useUsage();
  const account = usage.account;
  if (!account) return null;
  return (
    <p className={styles.account} title={signedInText(usage) ?? undefined}>
      <span className={styles.accountName}>{account.name}</span>
      {account.plan ? <span className={styles.accountPlan}>{account.plan}</span> : null}
    </p>
  );
}

/** A tooltip with the signed-in line first, when the read names an account. */
const withAccount = (signedIn: string | null, title: string) => (signedIn ? `${signedIn}\n${title}` : title);

function Note({
  text,
  title,
  layout,
  failed = false,
}: {
  text: string;
  title: string;
  layout: UsageMeterLayout;
  failed?: boolean;
}) {
  return (
    <NavLink to="/usage" className={styles.meter} title={title} aria-label={text} data-layout={layout} data-note>
      {layout === "stacked" ? null : <Icon name="navigation.usage" className={styles.gauge} />}
      <span className={styles.note} data-tone={failed ? "failed" : undefined}>
        {text}
      </span>
    </NavLink>
  );
}

const RETRY_ALL_TITLE =
  "Start every waiting card's turn now, for example after you switch account. A card that hits the limit again waits again.";

/**
 * The limit's words, shared by the desktop's line and the phone's red note so the two can't drift: its capitalised
 * name, the line's parts ("Weekly limit hit", "2 cards wait", "resets Sat 12 Dec 03:00"), the full line and the tooltip.
 */
function limitWords(limit: Limit, signedIn: string | null) {
  const name = limit.name.charAt(0).toUpperCase() + limit.name.slice(1);
  const cards = limit.waiting === 0 ? null : limit.waiting === 1 ? "1 card waits" : `${limit.waiting} cards wait`;
  const resets = limit.resetsAt ? resetWords(limit.resetsAt) : "";
  const parts = [`${name} hit`, cards, resets ? `resets ${resets}` : null].filter((part): part is string => part !== null);
  const title = withAccount(
    signedIn,
    [
      `${name} hit${resets ? ` · resets ${resets}` : ""}`,
      `${cards ? `${cards} for it. ` : ""}Cards carry on by themselves then, or as soon as a usage read shows the limit has lifted.`,
      "Usage is read every minute while cards wait.",
    ].join("\n"),
  );
  return { name, cards, resets, parts, text: parts.join(" · "), title };
}

/** While the plan's limit holds, on the desktop and in ☰'s sheet: one red line to the Usage page, and Retry all beside it. */
function LimitLine({ limit, layout, signedIn }: { limit: Limit; layout: UsageMeterLayout; signedIn: string | null }) {
  const [busy, setBusy] = useState(false);
  // A ref as well as state: a second click before the re-render must not send a second request.
  const busyRef = useRef(false);
  const { cards, resets, parts, text, title } = limitWords(limit, signedIn);

  async function retryAll() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await api.retryAll();
    } catch {
      // The meter keeps its line; usage.updated brings the state.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles.limit} data-layout={layout}>
      <NavLink to="/usage" className={styles.limitMeter} title={title} aria-label={text}>
        <Icon name="badges.limit-wait" size="md" />
        <span className={styles.limitWhat}>{parts[0]}</span>
        {cards ? ` · ${cards}` : null}
        {resets ? (
          <>
            {" · resets "}
            <span className={styles.limitTime}>{resets}</span>
          </>
        ) : null}
      </NavLink>
      <Button compact disabled={busy} title={RETRY_ALL_TITLE} onClick={() => void retryAll()}>
        Retry all
      </Button>
    </div>
  );
}

/**
 * While the plan's limit holds, in the phone's header: a red note of two short lines, the limit's name with "hit" and
 * "resets" with a short time. It opens ☰'s sheet, which has the full line, the cards waiting and Retry all. Its
 * spoken name is the desktop's full line.
 */
function LimitNote({
  limit, now, signedIn, onOpenMenu, menuOpen,
}: { limit: Limit; now: number; signedIn: string | null; onOpenMenu?: () => void; menuOpen?: boolean }) {
  const { name, text, title } = limitWords(limit, signedIn);
  const resets = limitResetShort(limit.resetsAt, now);
  return (
    <button
      type="button"
      className={styles.limitNote}
      data-layout="stacked"
      aria-expanded={menuOpen ?? false}
      aria-label={text}
      title={title}
      onClick={onOpenMenu}
    >
      <span className={styles.limitNoteLine} data-what>
        {name} hit
      </span>
      {resets ? (
        <span className={styles.limitNoteLine}>
          resets <time className={styles.limitTime}>{resets}</time>
        </span>
      ) : null}
    </button>
  );
}

/**
 * The plan-usage meter: session and week, each a slim bar and its percentage, then Fable's week as just "Fable 2%",
 * with no bar or countdown. While the plan's limit holds, the limit line instead. One component in three layouts, so
 * every place reads the same state, clock and colours:
 * - `line`, the desktop's header: one line, opening the Usage page.
 * - `rows`, ☰'s sheet on a phone: wider rows.
 * - `stacked`, the phone's header: session over week on one grid (label, bar, percentage), with the resets on the Usage
 *   page; while the limit holds, a red note that calls `onOpenMenu`.
 * - `rail`, the rail's foot (docs/changelog/2027-01-01-rail-you-resize.md): session and week side by side, each its
 *   name and figure over a bar as wide as its half, and when it resets under that, in words. When the read has only one
 *   of the two, it takes the foot's whole width.
 */
export function UsageMeter({
  layout = "line", onOpenMenu, menuOpen,
}: {
  layout?: UsageMeterLayout;
  onOpenMenu?: () => void;
  /** Whether ☰ is open, for the red note's `aria-expanded`. */
  menuOpen?: boolean;
} = {}) {
  const usage = useUsage();
  // Every reset `clockResets` lists, in every status, exactly as the Usage page's clock gets them, so both clocks
  // switch between 30 s and second ticks at the same moment and stay in phase. The retry time goes in too, as on the
  // page. Called before the early returns, as hooks must be.
  const now = useCountdownNow(clockResets(usage), retryAt(usage));
  const signedIn = signedInText(usage);

  // The limit's line and a note have no form of their own in the rail: they take the rows', which wraps.
  const plain = layout === "rail" ? "rows" : layout;
  if (usage.limit)
    return layout === "stacked" ? (
      <LimitNote limit={usage.limit} now={now} signedIn={signedIn} onOpenMenu={onOpenMenu} menuOpen={menuOpen} />
    ) : (
      <LimitLine limit={usage.limit} layout={plain} signedIn={signedIn} />
    );
  if (usage.status === "reading")
    return <Note text="Reading usage…" title={withAccount(signedIn, "Reading usage from Claude Code")} layout={plain} />;
  if (usage.status === "no-limits")
    return (
      <Note
        text="No plan limits"
        title={withAccount(signedIn, "Claude Code reported no plan limits, so there is nothing to show.")}
        layout={plain}
      />
    );
  // A failed read with the last windows kept (`windowsLive`) greys the meter instead of replacing it.
  const failed = usage.status === "failed";
  const retry = failed ? retryText(retryAt(usage), now) : "";
  if (failed && !(usage.windowsLive && usage.windows.length > 0)) {
    const sentence = `Usage unavailable: ${errorSentence(usage.error)}`;
    return <Note text="Usage unavailable" failed title={withAccount(signedIn, retry ? `${sentence} ${retry}` : sentence)} layout={plain} />;
  }

  const shown: { window: UsageWindow; short: string; long: string; bar: boolean }[] = [];
  const session = usage.windows.find((w) => w.kind === "session");
  const week = usage.windows.find((w) => w.kind === "weekly_all");
  const fable = usage.windows.find((w) => w.kind === "weekly_scoped" && w.model === "Fable");
  if (session) shown.push({ window: session, short: "Session", long: "session", bar: true });
  if (week) shown.push({ window: week, short: "Week", long: "week", bar: true });
  // Fable's week stays off the phone's two-line header: it has no bar to line up.
  if (fable && layout !== "stacked") shown.push({ window: fable, short: "Fable", long: "Fable", bar: false });
  if (shown.length === 0) return <Note text="Usage" title={withAccount(signedIn, "Plan usage")} layout={plain} />;

  // After a failed read the windows are an earlier read's: one whose reset passed since then shows as reset, never its old figure.
  const resetOf = (w: UsageWindow) => failed && resetSinceRead(w.resetsAt, usage.readAt, now);
  const label = failed
    ? `${usage.readAt ? `Usage from ${ago(usage.readAt, now)}` : "Usage"}: ${shown
        .map((s) => (resetOf(s.window) ? `${s.long} reset` : `${s.long} ${s.window.percent}% used`))
        .join(", ")}. The last read failed.`
    : `Usage: ${shown.map((s) => `${s.long} ${s.window.percent}% used`).join(", ")}`;
  const lines = shown.map((s) =>
    resetOf(s.window)
      ? `${s.short} reset at ${resetWords(s.window.resetsAt ?? "", new Date(now))}, after this read`
      : `${s.short} ${s.window.percent}% used, resets ${resetShort(s.window.resetsAt, now)}`,
  );
  let title: string;
  if (failed) {
    const head = [`Usage unavailable: ${errorSentence(usage.error)}`, ...lines];
    if (usage.readAt) head.push(`Last read at ${clockTime(usage.readAt)}, ${ago(usage.readAt, now)}.`);
    if (retry) head.push(retry);
    title = head.join("\n");
  } else {
    if (usage.readAt) lines.push(`Updated ${ago(usage.readAt, now)}`);
    title = lines.join("\n");
  }
  const stacked = layout === "stacked";
  const rail = layout === "rail";
  // In the rail a window goes across the whole foot when it has no other bar to share the row with.
  const pair = shown.filter((s) => s.bar).length === 2;
  return (
    <NavLink
      to="/usage"
      className={styles.meter}
      aria-label={label}
      title={withAccount(signedIn, title)}
      data-layout={layout}
      data-stale={failed || undefined}
    >
      {stacked || rail ? null : <Icon name="navigation.usage" className={styles.gauge} />}
      {shown.map((s) => {
        const reset = resetOf(s.window);
        const stale = failed || s.window.stale === true;
        const countdown = s.bar && !stacked && !reset ? countdownText(s.window.resetsAt, now) : null;
        return (
          <span
            key={s.short}
            className={styles.window}
            data-name={s.short}
            data-severity={reset ? undefined : s.window.severity}
            data-stale={stale || undefined}
            data-across={(rail && !(s.bar && pair)) || undefined}
          >
            <span className={styles.label}>{s.short}</span>
            {s.bar ? (
              <UsageBar
                percent={reset ? 0 : s.window.percent}
                severity={reset ? "" : s.window.severity}
                size="meter"
                stale={stale}
              />
            ) : null}
            <span className={styles.percent}>{reset ? null : `${s.window.percent}%`}</span>
            {countdown ? (
              <span className={styles.reset}>{rail ? (countdown === "now" ? "resets now" : `resets in ${countdown}`) : `· ${countdown}`}</span>
            ) : null}
          </span>
        );
      })}
    </NavLink>
  );
}
