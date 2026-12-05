import { outcomeSection, scanHowToVerify, type VerifyBullet as SharedBullet } from "@hive/shared";

export { outcomeSection };

/** One How to verify bullet: what the guide shows, the tick's key, and the short name a Fail writes into your feedback. */
export interface VerifyBullet extends Omit<SharedBullet, "lead"> {
  /** Its bold lead without the `**` and the trailing colon, else its first sentence, cut at about 80 characters. */
  lead: string;
}

const LEAD_LIMIT = 80;
const GET_LABEL = /^\*\*What you get:?\*\*:?[ \t]*$/;

function leadOf(bold: string | null, key: string): string {
  if (bold !== null) return bold;
  const sentence = /^.*?[.!?](?=\s|$)/.exec(key)?.[0] ?? key;
  if (sentence.length <= LEAD_LIMIT) return sentence;
  const cut = sentence.slice(0, LEAD_LIMIT);
  const space = cut.lastIndexOf(" ");
  return `${(space > LEAD_LIMIT / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The Outcome split in two: What you get (the rest of the section, without its label line) and the How to verify
 * bullets, each ready to show and to tick. The bullets are the list items after the How to verify label, up to the
 * first line that is neither a bullet, indented nor blank. Without bullets `verify` is empty and the caller shows
 * the whole Outcome as text.
 */
export function outcomeParts(text: string | null): { get: string | null; verify: VerifyBullet[] } {
  const section = outcomeSection(text);
  if (section === null) return { get: null, verify: [] };
  const lines = section.split("\n");
  const scan = scanHowToVerify(lines);
  const { label, end } = scan;
  const verify = scan.verify.map((bullet): VerifyBullet => ({ ...bullet, lead: leadOf(bullet.lead, bullet.key) }));
  if (verify.length === 0) return { get: section, verify: [] };
  // What's left: everything but the How to verify label and its bullets, and the What you get label line.
  const rest = [...lines.slice(0, label), ...lines.slice(end)].filter((line) => !GET_LABEL.test(line.trim()));
  const get = rest.join("\n").trim();
  return { get: get === "" ? null : get, verify };
}

/** The line a Fail writes into the feedback box for bullet number `n` (1-based): `✗ 2. lead — `, with its trailing space. */
export function failLine(n: number, lead: string): string {
  return `✗ ${n}. ${lead} — `;
}

/** What a feedback line for that bullet starts with, wherever you have edited the rest of it. */
function failPrefix(line: string): string {
  return line.replace(/[ \t]*—[ \t]*$/, "");
}

/** Whether a line of the box starts with the bullet's `✗ <n>. <lead>`. */
export function hasFailLine(text: string, line: string): boolean {
  const prefix = failPrefix(line);
  return text.split("\n").some((l) => l.startsWith(prefix));
}

/** Adds the line at the end of the box, unless one for that bullet is there. An empty box gets just the line. */
export function addFailLine(text: string, line: string): string {
  if (hasFailLine(text, line)) return text;
  return text === "" || text.endsWith("\n") ? text + line : `${text}\n${line}`;
}

/** Removes a line exactly as it was added, with or without its trailing space. An edited line is left alone. */
export function removeFailLine(text: string, line: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l === line || l === line.trimEnd());
  if (at === -1) return text;
  lines.splice(at, 1);
  return lines.join("\n");
}

/** One line for each failed bullet, in list order: what the box starts with. Ticks for bullets no longer listed are skipped. */
export function failedLines(verify: VerifyBullet[], ticks: Record<string, string>): string {
  return verify.flatMap((b, i) => (ticks[b.key] === "fail" ? [failLine(i + 1, b.lead)] : [])).join("\n");
}
