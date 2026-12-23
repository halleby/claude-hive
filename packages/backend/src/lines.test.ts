// The splitter a running command's output goes through (docs/changelog/2026-12-23-security-review-fixes.md).
import { describe, expect, it } from "vitest";
import { LINE_LIMIT, LineSplitter } from "./lines";

describe("LineSplitter", () => {
  it("gives whole lines whatever the chunks, and the rest at the end", () => {
    const s = new LineSplitter();
    expect(s.push("one\ntw")).toEqual(["one"]);
    expect(s.push("o\r")).toEqual([]);
    expect(s.push("\nthree\r\n\nfo")).toEqual(["two", "three", ""]);
    expect(s.end()).toEqual(["fo"]);
    expect(s.end()).toEqual([]);
  });

  it("drops colours", () => {
    expect(new LineSplitter().push("\u001b[31mred\u001b[0m\n")).toEqual(["red"]);
  });

  it("shows what a progress bar wrote last, and keeps a line that ends in two carriage returns", () => {
    const s = new LineSplitter();
    expect(s.push("10%\r20%\r")).toEqual([]);
    expect(s.push("30%\r")).toEqual([]);
    expect(s.push("done\nerror\r\r\n")).toEqual(["done", "error"]);
  });

  it("holds a bounded amount of a line that never ends", () => {
    const s = new LineSplitter();
    let passed = 0;
    const started = Date.now();
    for (let i = 0; i < 2000; i++) passed += s.push("x".repeat(16 * 1024)).reduce((n, l) => n + l.length, 0);
    const rest = s.end().join("").length;
    expect(rest).toBeLessThanOrEqual(LINE_LIMIT);
    expect(passed + rest).toBe(2000 * 16 * 1024);
    expect(Date.now() - started).toBeLessThan(5000);
    for (let i = 0; i < 1000; i++) expect(s.push(`${i}%\r`)).toEqual([]);
    expect(s.end()).toEqual(["999%"]);
  });
});
