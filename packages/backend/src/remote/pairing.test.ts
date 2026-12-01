// The pairing offer and the passphrase's words (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Pairing).
import { describe, expect, it } from "vitest";
import { normalizePassphrase, OFFER_MS, PairingOffer, phoneName } from "./pairing";
import { WORDS } from "./words";

/** A clock the test moves. */
function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

describe("the word list", () => {
  it("has exactly 1,024 unique, short, lowercase words with no hyphens", () => {
    expect(WORDS).toHaveLength(1024);
    expect(new Set(WORDS).size).toBe(1024);
    for (const word of WORDS) expect(word).toMatch(/^[a-z]{3,7}$/);
  });

  it("has no two words that are anagrams of each other, and no word with its plural", () => {
    const sorted = WORDS.map((w) => [...w].sort().join(""));
    expect(new Set(sorted).size).toBe(WORDS.length);
    const set = new Set(WORDS);
    expect(WORDS.filter((w) => set.has(`${w}s`))).toEqual([]);
  });
});

describe("a pairing offer", () => {
  it("has a 128-bit base64url link code and a four-word passphrase from the list", () => {
    const offer = new PairingOffer();
    expect(offer.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(offer.code, "base64url")).toHaveLength(16);
    const words = offer.passphrase.split(" ");
    expect(words).toHaveLength(4);
    for (const word of words) expect(WORDS).toContain(word);
  });

  it("picks its words and code from the random source it's given", () => {
    const picks = [0, 1, 2, 1023];
    const offer = new PairingOffer(Date.now, {
      bytes: (n) => Buffer.alloc(n, 0xab),
      int: (max) => {
        expect(max).toBe(1024);
        return picks.shift()!;
      },
    });
    expect(offer.passphrase).toBe([WORDS[0], WORDS[1], WORDS[2], WORDS[1023]].join(" "));
    expect(offer.code).toBe(Buffer.alloc(16, 0xab).toString("base64url"));
  });

  it("pairs once with the code, then is closed", () => {
    const offer = new PairingOffer();
    expect(offer.attempt({ code: offer.code })).toBe("paired");
    expect(offer.open).toBe(false);
    expect(offer.attempt({ code: offer.code })).toBe("closed");
    expect(offer.attempt({ passphrase: offer.passphrase })).toBe("closed");
  });

  it("pairs with the passphrase as typed on a phone: any case, hyphens and extra spaces", () => {
    const offer = new PairingOffer();
    const typed = `  ${offer.passphrase.toUpperCase().split(" ").join(" -  ")} `;
    expect(offer.attempt({ passphrase: typed })).toBe("paired");
  });

  it("expires after 10 minutes", () => {
    const c = clock();
    const offer = new PairingOffer(c.now);
    expect(offer.expiresAt).toBe(c.now() + OFFER_MS);
    c.advance(OFFER_MS - 1);
    expect(offer.open).toBe(true);
    c.advance(1);
    expect(offer.open).toBe(false);
    expect(offer.attempt({ code: offer.code })).toBe("closed");
  });

  it("ends after five misses, counted on the code and the passphrase together", () => {
    const offer = new PairingOffer();
    expect(offer.attempt({ code: "nope" })).toBe("miss");
    expect(offer.attempt({ passphrase: "apple tiger river stone" })).toBe("miss");
    expect(offer.attempt({ code: "" })).toBe("miss");
    expect(offer.attempt({ passphrase: "" })).toBe("miss");
    expect(offer.open).toBe(true);
    expect(offer.attempt({ code: `${offer.code}x` })).toBe("miss");
    expect(offer.open).toBe(false);
    expect(offer.attempt({ code: offer.code })).toBe("closed");
  });
});

describe("normalizePassphrase", () => {
  it("lowercases, turns runs of spaces and hyphens into one space, and trims", () => {
    expect(normalizePassphrase("Apple-  Tiger  river-STONE")).toBe("apple tiger river stone");
    expect(normalizePassphrase("  a--b \t c ")).toBe("a b c");
  });
});

describe("phoneName", () => {
  it("names a phone by its device and browser, else 'A phone'", () => {
    expect(phoneName(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    )).toBe("iPhone · Safari");
    expect(phoneName(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
    )).toBe("iPhone · Chrome");
    expect(phoneName(
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
    )).toBe("Android · Chrome");
    expect(phoneName(
      "Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
    )).toBe("Android · Firefox");
    expect(phoneName("curl/8.0")).toBe("A phone");
    expect(phoneName(undefined)).toBe("A phone");
  });
});
