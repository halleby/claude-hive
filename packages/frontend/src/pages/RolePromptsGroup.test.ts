import { describe, expect, it } from "vitest";
import type { RoleInfo } from "@hive/shared";
import { group } from "./RolePrompts";

const role = (name: string, lane: RoleInfo["lane"]) => ({ name, lane }) as RoleInfo;

describe("group", () => {
  it("puts a lane that comes back under its first heading, in first-appearance order", () => {
    const groups = group([role("a", "spec"), role("b", "build"), role("c", "spec"), role("d", null)]);
    expect(groups.map((g) => g.label)).toEqual(["Spec", "Build", "Across lanes"]);
    expect(groups[0]!.roles.map((r) => r.name)).toEqual(["a", "c"]);
  });
});
