import { describe, expect, it } from "vitest";
import { tokenCount } from "./words";

describe("tokenCount past a million", () => {
  it("keeps M until it would round to 1000.0M", () => {
    expect(tokenCount(999_949_999)).toBe("999.9M");
    expect(tokenCount(99_900_000)).toBe("99.9M");
  });

  it("reads B from the rounding edge", () => {
    expect(tokenCount(999_950_000)).toBe("1.00B");
    expect(tokenCount(1_234_000_000)).toBe("1.23B");
    expect(tokenCount(9_994_999_999)).toBe("9.99B");
    expect(tokenCount(9_995_000_000)).toBe("10.0B");
    expect(tokenCount(12_340_000_000)).toBe("12.3B");
  });
});
