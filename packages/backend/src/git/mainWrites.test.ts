import { describe, expect, it } from "vitest";
import { MainWrites } from "./mainWrites";

describe("one write to main at a time", () => {
  it("runs a project's writes in order, one after the other, and another project's beside them", async () => {
    const writes = new MainWrites();
    const log: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const first = writes.run("p", async () => {
      log.push("first starts");
      await held;
      log.push("first ends");
      return 1;
    });
    const second = writes.run("p", async () => {
      log.push("second");
      return 2;
    });
    await writes.run("q", async () => void log.push("other project"));
    expect(log).toEqual(["first starts", "other project"]);
    release();
    expect(await Promise.all([first, second])).toEqual([1, 2]);
    expect(log).toEqual(["first starts", "other project", "first ends", "second"]);
  });

  it("gives a failed write to its caller only, and goes on with the next", async () => {
    const writes = new MainWrites();
    const failed = writes.run("p", () => Promise.reject(new Error("refused")));
    const next = writes.run("p", async () => "went in");
    await expect(failed).rejects.toThrow("refused");
    expect(await next).toBe("went in");
  });

  it("knows only the commits the hive put on that project's main", () => {
    const writes = new MainWrites();
    writes.wrote("p", "a");
    writes.wrote("p", "b");
    expect(writes.allOwn("p", ["b", "a"])).toBe(true);
    expect(writes.allOwn("p", ["b", "someone's"])).toBe(false);
    expect(writes.allOwn("p", [])).toBe(false);
    expect(writes.allOwn("q", ["a"])).toBe(false);
    writes.forget("p");
    expect(writes.allOwn("p", ["a"])).toBe(false);
  });
});
