// Where adb is, and the port its server listens on (docs/specs/2026-12-14-phone-connection-status-in-the-header.md,
// Key decisions). Pure: the tests pass their own environment, platform and `exists`.
import { posix, win32 } from "node:path";

/** adb's own default, when `ANDROID_ADB_SERVER_PORT` isn't a port. */
export const ADB_DEFAULT_PORT = 5037;

/** An environment variable, read case-insensitively on Windows, where `Path` is as common as `PATH`. */
function envValue(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, name: string): string | undefined {
  if (platform !== "win32") return env[name] || undefined;
  const key = Object.keys(env).find((k) => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key] || undefined;
}

/**
 * The adb program, or null: on `PATH`, then in `ANDROID_HOME/platform-tools`, `ANDROID_SDK_ROOT/platform-tools`, and
 * the SDK's default folder (`%LOCALAPPDATA%\Android\Sdk` on Windows, `~/Library/Android/sdk` on macOS,
 * `~/Android/Sdk` on Linux).
 */
export function findAdb(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, exists: (path: string) => boolean): string | null {
  const windows = platform === "win32";
  const join = windows ? win32.join : posix.join;
  const program = windows ? "adb.exe" : "adb";
  const candidates: string[] = [];
  for (const dir of (envValue(env, platform, "PATH") ?? "").split(windows ? ";" : ":")) {
    const clean = dir.trim().replace(/^"(.*)"$/, "$1");
    if (clean !== "") candidates.push(join(clean, program));
  }
  for (const name of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) {
    const sdk = envValue(env, platform, name);
    if (sdk) candidates.push(join(sdk, "platform-tools", program));
  }
  const local = envValue(env, platform, "LOCALAPPDATA");
  const home = envValue(env, platform, "HOME");
  if (windows && local) candidates.push(join(local, "Android", "Sdk", "platform-tools", program));
  else if (platform === "darwin" && home) candidates.push(join(home, "Library", "Android", "sdk", "platform-tools", program));
  else if (platform === "linux" && home) candidates.push(join(home, "Android", "Sdk", "platform-tools", program));
  return candidates.find((path) => exists(path)) ?? null;
}

/** `ANDROID_ADB_SERVER_PORT` when it is a port, as adb reads it, else 5037. */
export function adbPort(env: NodeJS.ProcessEnv): number {
  const raw = env.ANDROID_ADB_SERVER_PORT?.trim();
  if (!raw || !/^\d+$/.test(raw)) return ADB_DEFAULT_PORT;
  const port = Number(raw);
  return port >= 1 && port <= 65535 ? port : ADB_DEFAULT_PORT;
}
