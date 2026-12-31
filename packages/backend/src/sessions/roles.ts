// A role is a Markdown file in roles/: settings at the top (front matter), instructions below
// (docs/architecture/roles.md).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Lane, SharedRuleInfo } from "@hive/shared";
import { EFFORTS, type Effort, type Role } from "./types";

export const ROLES_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../../roles");

/** A file's front matter and the text below it, or null when it has none. */
function frontMatter(source: string): { settings: Record<string, string>; body: string } | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) return null;
  const settings: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const kv = /^\s*([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/.exec(line);
    if (kv) settings[kv[1]!] = kv[2]!;
  }
  return { settings, body: match[2]!.trim() };
}

export function parseRole(name: string, source: string): Role {
  const parsed = frontMatter(source);
  if (!parsed) throw new Error(`Role ${name} has no front matter`);
  const { settings, body } = parsed;
  if (!settings.model) throw new Error(`Role ${name} has no model`);
  const effort = settings.effort;
  if (effort && !(EFFORTS as readonly string[]).includes(effort)) {
    throw new Error(`Role ${name} has effort "${effort}"; use low, medium, high, xhigh or max`);
  }
  return {
    name,
    ...(settings.lane ? { lane: settings.lane } : {}),
    model: settings.model,
    ...(effort ? { effort: effort as Effort } : {}),
    kind: settings.kind ?? "conversation",
    instructions: body,
  };
}

/**
 * A file in roles/shared/: rules several roles share, added after each named role's own text
 * (docs/specs/2026-12-03-review-the-role-instructions.md, The loader and the Role prompts page).
 */
export interface SharedRules {
  /** The file name without `.md`, e.g. "hands-off". */
  id: string;
  title: string;
  summary: string;
  /** The roles it's added to, from the front matter's comma-separated `roles:`. */
  roles: string[];
  /** The text after the front matter. */
  text: string;
}

const sharedPath = (id: string) => `roles/shared/${id}.md`;

/** Reads one shared file, or throws why it's broken. Which roles have a file is readShared's check. */
export function parseShared(id: string, source: string): SharedRules {
  const parsed = frontMatter(source);
  if (!parsed) throw new Error(`Shared rules ${sharedPath(id)} have no front matter`);
  const { settings, body } = parsed;
  const title = settings.title?.trim() ?? "";
  const summary = settings.summary?.trim() ?? "";
  const roles = (settings.roles ?? "").split(",").map((name) => name.trim()).filter((name) => name !== "");
  if (!title) throw new Error(`Shared rules ${sharedPath(id)} have no title`);
  if (!summary) throw new Error(`Shared rules ${sharedPath(id)} have no summary`);
  if (roles.length === 0) throw new Error(`Shared rules ${sharedPath(id)} name no roles`);
  return { id, title, summary, roles, text: body };
}

/**
 * Every `*.md` file in `<dir>/shared/`, in file-name order, read now. A missing folder means none. A broken file is
 * left out of `files`, and `error` is the first broken file's reason: one that can't be read, has no front matter, an
 * empty title, summary or roles, or names a role with no `<dir>/<name>.md`.
 */
export function readShared(dir: string = ROLES_DIR): { files: SharedRules[]; error: string | null } {
  const folder = join(dir, "shared");
  if (!existsSync(folder)) return { files: [], error: null };
  const files: SharedRules[] = [];
  let error: string | null = null;
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".md")).sort()) {
    const id = file.slice(0, -".md".length);
    try {
      let source: string;
      try {
        source = readFileSync(join(folder, file), "utf8");
      } catch (err) {
        throw new Error(`Shared rules ${sharedPath(id)} can't be read: ${(err as Error).message}`);
      }
      const shared = parseShared(id, source);
      const missing = shared.roles.filter((name) => !existsSync(join(dir, `${name}.md`)));
      if (missing.length) throw new Error(`Shared rules ${sharedPath(id)} name a role with no file: ${missing.join(", ")}`);
      files.push(shared);
    } catch (err) {
      error ??= (err as Error).message;
    }
  }
  return { files, error };
}

/** The role with its shared files added: `own` is its file's text, `instructions` that text and then each file's. */
function withShared(role: Role, shared: SharedRules[]): Role {
  const mine = shared.filter((file) => file.roles.includes(role.name));
  return {
    ...role,
    own: role.instructions,
    shared: mine.map((file) => file.id),
    instructions: [role.instructions, ...mine.map((file) => file.text)].join("\n\n"),
  };
}

/** The role sessions get: its file, then the shared files that name it. A broken shared file throws its reason. */
export function loadRole(name: string, dir: string = ROLES_DIR): Role {
  const shared = readShared(dir);
  if (shared.error) throw new Error(shared.error);
  return withShared(parseRole(name, readFileSync(join(dir, `${name}.md`), "utf8")), shared.files);
}

/** A file in roles/, read as a role, or the reason it can't be. */
export type RoleEntry = { name: string; role: Role } | { name: string; error: string };

/**
 * Every `*.md` file in the folder, read now, each with its shared files added
 * (docs/specs/2026-11-27-role-prompts-page.md, Backend). A broken shared file gives every entry its reason.
 */
export function listRoles(dir: string = ROLES_DIR): RoleEntry[] {
  const shared = readShared(dir);
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file): RoleEntry => {
      const name = file.slice(0, -".md".length);
      if (shared.error) return { name, error: shared.error };
      try {
        return { name, role: withShared(parseRole(name, readFileSync(join(dir, file), "utf8")), shared.files) };
      } catch (error) {
        return { name, error: (error as Error).message };
      }
    });
}

/** The shared files for the Role prompts page, in file-name order; a broken one is left out, since its roles show it. */
export function listShared(dir: string = ROLES_DIR): SharedRuleInfo[] {
  return readShared(dir).files.map((file) => ({ ...file, path: sharedPath(file.id) }));
}

/**
 * The roles the table in docs/architecture/roles.md names that have no file yet, listed greyed out on the Role prompts page.
 * Temporary: the slice that writes a role's file removes its entry. A file of the same name always wins.
 */
export const PLANNED_ROLES: readonly { name: string; lane: Lane | null }[] = [
  { name: "manager", lane: null },
];
