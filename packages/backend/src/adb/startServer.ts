// `adb start-server`, when no server answers (docs/specs/2026-12-14-phone-connection-status-in-the-header.md, A closed or
// refused connection). The server it starts outlives the hive, which never stops it.
import { spawn, type ChildProcess } from "node:child_process";
import { dirname } from "node:path";

/**
 * Runs `adb start-server` and resolves once the client exits, fails to start, or `timeoutMs` passes; never throws.
 * - `exit`, never `close`: on Windows the server inherits the client's handles, so a piped `close` never comes.
 * - `cwd` is adb's own folder: on Windows a server started from a card's worktree would hold that folder, and Park and
 *   the landing couldn't remove it.
 * - After the timeout only the client is killed; a server it started keeps running.
 */
export function startAdbServer(adbPath: string, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(adbPath, ["start-server"], { stdio: "ignore", windowsHide: true, cwd: dirname(adbPath) });
    } catch {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // The client is gone already.
      }
      finish();
    }, timeoutMs);
    timer.unref?.();
    child.once("exit", finish);
    child.once("error", finish);
  });
}
