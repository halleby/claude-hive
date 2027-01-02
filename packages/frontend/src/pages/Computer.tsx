import { useState } from "react";
import { adbLines, MACHINE_KEPT_MS, phoneLinks, type AdbNamed, type MachineHistory } from "@hive/shared";
import { useAdb } from "../components/adb";
import { hourPoints, memoryWords, useMachine, useMachineHistory } from "../components/machine";
import { MachineChart } from "../components/MachineChart";
import { PageFrame, PageHead, PageNote } from "../components/PageFrame";
import { PhoneLinks } from "../components/PhoneLinks";
import { Icon } from "../components/ui/Icon";
import { Panel } from "../components/ui/Panel";
import { clockTime } from "../components/usageTime";
import styles from "./Computer.module.css";

const clock = (at: number) => clockTime(new Date(at).toISOString());

interface FigureProps {
  title: string;
  what: "cpu" | "memory";
  history: MachineHistory;
  /** The memory's size, to say a share of it in GB. */
  bytes?: number;
}

/** One figure: what it is now, or at the point you touch, over its line for the last hour. */
function Figure({ title, what, history, bytes }: FigureProps) {
  const [at, setAt] = useState<number | null>(null);
  const latest = history.samples.at(-1);
  const now = latest?.at ?? Date.now();
  const points = hourPoints(history.samples, what, now);
  // Looked up in every answer: the newest point still changes, and the oldest leaves the hour.
  const point = points.find((p) => p.at === at);
  const percent = point?.percent ?? latest?.[what] ?? null;
  // From the samples, not the points: a 30-second average hides a short peak, and "now" could stand above "highest".
  const figures = history.samples.map((s) => s[what]).filter((f) => f !== null);
  return (
    <Panel title={title} className={styles.panel}>
      <p className={styles.now}>
        <span className={styles.figure}>{percent === null ? "–" : `${percent}%`}</span>
        <span className={styles.when}>
          {point ? `at ${clock(point.at)}` : "now"}
          {bytes && percent !== null ? ` · ${memoryWords(percent, bytes)}` : ""}
        </span>
      </p>
      {points.length > 0 ? (
        <>
          <MachineChart name={title} points={points} now={now} onPoint={(p) => setAt(p?.at ?? null)} />
          <p className={styles.sums}>
            Average <span className={styles.mono}>{Math.round(figures.reduce((a, b) => a + b, 0) / figures.length)}%</span>
            {" · highest "}
            <span className={styles.mono}>{Math.max(...figures)}%</span>
          </p>
        </>
      ) : (
        <p className={styles.sums}>{latest ? "The hive can't read this on macOS." : "The first figure comes in a few seconds."}</p>
      )}
    </Panel>
  );
}

/**
 * The computer the hive runs on, behind ☰'s foot (docs/changelog/2026-12-25-phone-menu-tiles-and-the-computers-load.md):
 * its CPU and memory over the last hour, and the devices on adb, each by its name on its own line. A paired phone gets
 * the names without the serials, from the computer's own status (docs/changelog/2027-01-02-device-names-on-a-paired-phone.md).
 */
export function Computer() {
  const { value: status } = useMachine();
  const { value: history, stale } = useMachineHistory();
  const adb = useAdb();
  const devices: AdbNamed[] =
    adb && adb.error === null
      ? adb.devices.map((device) => {
          const alone = { ...adb, devices: [device] };
          return { words: adbLines(alone)[0]!, links: phoneLinks(alone) };
        })
      : adb ? [] : (status?.devices ?? []);
  const young = history !== null && Date.now() - history.since < MACHINE_KEPT_MS;
  return (
    <PageFrame width="reading">
      <PageHead title="Computer">
        <PageNote>
          The computer the hive runs on, over the last hour.
          {young ? ` The log starts at ${clock(history.since)}, when the hive started.` : ""}
        </PageNote>
      </PageHead>
      {stale ? (
        <p className={styles.error} role="alert">
          The hive doesn&apos;t answer.{history ? " These are the last figures." : ""}
        </p>
      ) : null}
      {history ? (
        <>
          <Figure title="CPU" what="cpu" history={history} />
          <Figure title="RAM" what="memory" history={history} bytes={status?.memoryBytes} />
        </>
      ) : null}
      {status?.phone ? (
        <Panel title="Devices on ADB">
          {devices.length > 0 ? (
            <ul className={styles.devices}>
              {/* Keyed by place: two phones of one model read the same, and a repeated key leaves a row behind. */}
              {devices.map(({ words, links }, i) => (
                <li key={i} className={styles.device}>
                  {links.length > 0 ? <PhoneLinks links={links} /> : <Icon name="navigation.adb" />}
                  <span>{words}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.phone}>
              {status.phoneLinks.length > 0 ? <PhoneLinks links={status.phoneLinks} /> : <Icon name="navigation.adb" />}
              {status.phone}
            </p>
          )}
        </Panel>
      ) : null}
    </PageFrame>
  );
}
