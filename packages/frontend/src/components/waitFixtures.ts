import type { WaitProject } from "@hive/shared";

/** A project's mark as the picker's options and links carry it, for tests. */
export const waitProject = (id: string, name = id): WaitProject => ({ id, name, color: "blue", icon: "bee" });
