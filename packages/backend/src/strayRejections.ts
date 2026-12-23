// A promise rejection nobody handled is logged with its stack, and ends the process with code 1. It exits through
// `process.exit`, so the `exit` handler still stops the apps and lets go of the database
// (docs/changelog/2026-12-23-stop-never-ends-the-hive.md). No imports: it must load in a bare child Node.
export function exitOnStrayRejection(): void {
  process.on("unhandledRejection", (reason) => {
    const text = reason instanceof Error ? (reason.stack ?? String(reason)) : String(reason);
    console.error(`Unhandled promise rejection, the hive ends: ${text}`);
    process.exit(1);
  });
}
