import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { startAdbServer } from "./startServer";

describe("startAdbServer", () => {
  it("resolves when the program exits with an error", async () => {
    // Node, asked to run a script named start-server in its own folder, exits with code 1.
    await expect(startAdbServer(process.execPath, 10_000)).resolves.toBeUndefined();
  });

  it("resolves when the program isn't there", async () => {
    await expect(startAdbServer(join(tmpdir(), "no-such-folder-hive", "adb.exe"), 10_000)).resolves.toBeUndefined();
  });
});
