// The pairing offer (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Pairing): one at a time, held in memory, so a
// restart drops it. It holds a 128-bit link code and a four-word passphrase (40 bits). Either one pairs one phone,
// once, within 10 minutes, and five wrong tries, on the code and the passphrase together, end it.
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { WORDS } from "./words";

/** An offer is good for 10 minutes. */
export const OFFER_MS = 10 * 60_000;
/** Five misses end the offer. */
export const OFFER_TRIES = 5;

export interface PairingRandom {
  /** `n` random bytes. */
  bytes(n: number): Buffer;
  /** A whole number in [0, max). */
  int(max: number): number;
}

export const cryptoRandom: PairingRandom = { bytes: (n) => randomBytes(n), int: (max) => randomInt(max) };

/** Lowercase, runs of spaces and hyphens to one space, trimmed: "Apple-  Tiger" → "apple tiger". */
export function normalizePassphrase(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, " ").trim();
}

/** A constant-time comparison of two strings of any length. */
function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

export type PairOutcome = "paired" | "miss" | "closed";

export class PairingOffer {
  readonly code: string;
  readonly passphrase: string;
  readonly expiresAt: number;
  private misses = 0;
  private used = false;

  constructor(private readonly now: () => number = Date.now, random: PairingRandom = cryptoRandom) {
    this.code = random.bytes(16).toString("base64url");
    this.passphrase = Array.from({ length: 4 }, () => WORDS[random.int(WORDS.length)]!).join(" ");
    this.expiresAt = now() + OFFER_MS;
  }

  /** Still open: not used, not run out, and fewer than five misses. */
  get open(): boolean {
    return !this.used && this.misses < OFFER_TRIES && this.now() < this.expiresAt;
  }

  /**
   * One try with the link's code or a typed passphrase. A match pairs and ends the offer; anything else is a miss,
   * which counts toward the five. A try on an offer that's already closed is `closed`, and counts for nothing.
   */
  attempt(answer: { code: string } | { passphrase: string }): PairOutcome {
    if (!this.open) return "closed";
    const match = "code" in answer
      ? sameText(String(answer.code), this.code)
      : sameText(normalizePassphrase(String(answer.passphrase)), this.passphrase);
    if (match) {
      this.used = true;
      return "paired";
    }
    this.misses += 1;
    return "miss";
  }
}

/** A phone's name from its User-Agent: "iPhone · Safari", "Android · Chrome", else "A phone". */
export function phoneName(userAgent: string | undefined): string {
  const ua = userAgent ?? "";
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : null;
  if (!device) return "A phone";
  // Order matters: Chrome's and Edge's UAs on iOS still say Safari, and Edge's on Android still say Chrome.
  const browser =
    /EdgiOS|EdgA|Edg\//.test(ua) ? "Edge"
    : /FxiOS|Firefox\//.test(ua) ? "Firefox"
    : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /CriOS|Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : null;
  return browser ? `${device} · ${browser}` : device;
}
