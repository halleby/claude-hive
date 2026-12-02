// Windows toasts (docs/specs/2026-12-02-notifications-on-windows.md), on fakes: PowerShell never runs here, except the
// one Windows-only check at the end, which asks the real script for an unknown op and for the status, and never shows a
// toast or plays a sound.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { execRun, type Note, type RunResult } from "./sender";
import {
  AUMID, defaultWindowsDeps, defaultWindowsSoundDeps, encodeRequest, hiveGroup, powershellPath, readAnswer, toastTag,
  toastXml, WindowsSounds, WindowsToastSender, type RunKillable, type WindowsDeps,
} from "./windows";

const OK: RunResult = { code: 0, stdout: "", stderr: "", timedOut: false, error: null };
const answer = (json: Record<string, unknown>, over: Partial<RunResult> = {}): RunResult =>
  ({ ...OK, stdout: `${JSON.stringify(json)}\n`, ...over });

const note: Note = {
  title: "flux",
  subtitle: "Printer font size",
  message: "Round the font size up or down?",
  open: "http://127.0.0.1:4317/cards/c1",
  group: "hive-c1",
  sound: "default",
};

/** The request a run was given: its last argument, decoded. */
const decode = (args: string[]): Record<string, unknown> =>
  JSON.parse(Buffer.from(args.at(-1)!, "base64").toString("utf8")) as Record<string, unknown>;

interface Call {
  file: string;
  args: string[];
  timeout: number;
  request: Record<string, unknown>;
  /** Ends the run with this result; only for calls a `held` fake holds. */
  finish: (result: RunResult) => void;
}

/**
 * A sender on fake deps. Each run answers from `respond`, or, with `held`, waits until the test finishes it. The clock
 * moves with `tick`.
 */
function fake(options: { respond?: (request: Record<string, unknown>) => RunResult; held?: boolean } = {}) {
  const calls: Call[] = [];
  const logged: string[] = [];
  let clock = Date.parse("2026-12-02T10:00:00.000Z");
  const respond = options.respond ?? ((request) =>
    request.op === "status" ? answer({ ok: true, setting: "on", doNotDisturb: false }) : answer({ ok: true }));
  const deps: WindowsDeps = {
    run: (file, args, { timeout }) => new Promise((resolve) => {
      const request = decode(args);
      calls.push({ file, args, timeout, request, finish: resolve });
      if (!options.held) resolve(respond(request));
    }),
    now: () => new Date(clock),
    log: (m) => logged.push(m),
    systemRoot: "C:\\Windows",
    script: "C:\\hive\\packages\\backend\\assets\\windows-toast.ps1",
    icon: "C:\\hive\\packages\\backend\\assets\\hive-icon.png",
    dbPath: "C:\\Users\\me\\.claude-hive\\hive.db",
  };
  return {
    sender: new WindowsToastSender(deps),
    calls,
    logged,
    ops: () => calls.map((c) => c.request.op),
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

/** Let promise callbacks run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("toastXml (How to verify 1)", () => {
  it("has the title, subtitle and message in order, and opens the URL from the toast and from Open by protocol", () => {
    expect(toastXml(note)).toBe(
      `<toast launch="http://127.0.0.1:4317/cards/c1" activationType="protocol">`
      + `<visual><binding template="ToastGeneric">`
      + `<text>flux</text><text>Printer font size</text><text>Round the font size up or down?</text>`
      + `</binding></visual>`
      + `<actions><action content="Open" activationType="protocol" arguments="http://127.0.0.1:4317/cards/c1"/></actions>`
      + `<audio src="ms-winsoundevent:Notification.Default"/>`
      + `</toast>`,
    );
  });

  it("leaves the subtitle out when it's empty", () => {
    const xml = toastXml({ ...note, subtitle: "" });
    expect(xml.match(/<text>/g)).toHaveLength(2);
    expect(xml).toContain(`<text>flux</text><text>Round the font size up or down?</text>`);
  });

  it("escapes & < > \" ' in every value, the URL too, and adds no appLogoOverride", () => {
    const xml = toastXml({
      title: `A & B <x>`, subtitle: `"quoted" 'single'`, message: `1 < 2 > 0 & done`,
      open: `http://127.0.0.1:4317/cards/a?b=1&c="2"`, group: "hive-c1", sound: "default",
    });
    expect(xml).toContain(`<text>A &amp; B &lt;x&gt;</text>`);
    expect(xml).toContain(`<text>&quot;quoted&quot; &apos;single&apos;</text>`);
    expect(xml).toContain(`<text>1 &lt; 2 &gt; 0 &amp; done</text>`);
    expect(xml).toContain(`launch="http://127.0.0.1:4317/cards/a?b=1&amp;c=&quot;2&quot;"`);
    expect(xml).toContain(`arguments="http://127.0.0.1:4317/cards/a?b=1&amp;c=&quot;2&quot;"`);
    expect(xml).not.toContain("appLogoOverride");
    expect(xml).not.toContain("<image");
  });

  it("drops characters XML can't hold, so a stray control character can't sink the toast", () => {
    expect(toastXml({ ...note, title: "bell\u0007 here" })).toContain("<text>bell here</text>");
  });

  it("is silent for None, and names Windows' sound event for default, Email, Messaging and Calendar reminder (How to verify 3)", () => {
    expect(toastXml({ ...note, sound: "none" })).toContain(`<audio silent="true"/>`);
    const event = (sound: string) => /ms-winsoundevent:([\w.]+)/.exec(toastXml({ ...note, sound }))?.[1];
    expect(event("default")).toBe("Notification.Default");
    expect(event("Email")).toBe("Notification.Mail");
    expect(event("Messaging")).toBe("Notification.IM");
    expect(event("Calendar reminder")).toBe("Notification.Reminder");
    // A macOS name stored before reads as the default.
    expect(event("Glass")).toBe("Notification.Default");
  });
});

describe("the tag and the group (How to verify 2)", () => {
  it("hashes a note's group to a 16-hex tag, the same for the same group and another for another", () => {
    expect(toastTag("hive-c1")).toMatch(/^[0-9a-f]{16}$/);
    expect(toastTag("hive-c1")).toBe(toastTag("hive-c1"));
    expect(toastTag("hive-c2")).not.toBe(toastTag("hive-c1"));
    expect(toastTag(`hive-${"x".repeat(200)}`)).toHaveLength(16);
  });

  it("names this hive's group hive- plus 8 hex from its database path, and another path another group", () => {
    const one = hiveGroup("C:\\Users\\me\\.claude-hive\\hive.db");
    expect(one).toMatch(/^hive-[0-9a-f]{8}$/);
    expect(hiveGroup("C:\\Users\\me\\.claude-hive\\hive.db")).toBe(one);
    expect(hiveGroup("C:\\work\\card\\.hive-test.db")).not.toBe(one);
  });
});

describe("a send (How to verify 1)", () => {
  it("runs Windows PowerShell 5.1 on the script with one base64 argument and a 10 s timeout, asking to show the toast", async () => {
    const { sender, calls } = fake();
    expect(await sender.send({ ...note, title: "Søren's printer" })).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.file).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(call.args).toEqual([
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
      "C:\\hive\\packages\\backend\\assets\\windows-toast.ps1", call.args.at(-1),
    ]);
    expect(call.args.at(-1)).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(call.timeout).toBe(10_000);
    expect(call.request).toEqual({
      op: "show",
      aumid: "ClaudeHive",
      name: "Claude Hive",
      icon: "C:\\hive\\packages\\backend\\assets\\hive-icon.png",
      xml: toastXml({ ...note, title: "Søren's printer" }),
      tag: toastTag("hive-c1"),
      group: hiveGroup("C:\\Users\\me\\.claude-hive\\hive.db"),
    });
    // The title survives the base64 as UTF-8.
    expect(String(call.request.xml)).toContain("Søren&apos;s printer");
  });

  it("runs with no shell, and finds the script and the icon beside each other in the backend's assets", () => {
    const deps = defaultWindowsDeps("C:\\Users\\me\\.claude-hive\\hive.db");
    expect(deps.run).toBe(execRun);
    expect(deps.script.replace(/\\/g, "/")).toMatch(/packages\/backend\/assets\/windows-toast\.ps1$/);
    expect(deps.icon.replace(/\\/g, "/")).toMatch(/packages\/backend\/assets\/hive-icon\.png$/);
    expect(powershellPath("C:\\Windows")).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
  });

  it("encodes the request as base64 of UTF-8 JSON", () => {
    const encoded = encodeRequest({ op: "show", title: "ø" });
    expect(JSON.parse(Buffer.from(encoded, "base64").toString("utf8"))).toEqual({ op: "show", title: "ø" });
  });
});

describe("a send that fails (How to verify 4)", () => {
  const failing = async (result: RunResult) => {
    const { sender, logged } = fake({ respond: (r) => (r.op === "show" ? result : answer({ ok: true, setting: "on" })) });
    const sent = await sender.send(note);
    return { sent, status: await sender.status({ fresh: false }), logged };
  };

  it("reads the script's error, a non-zero exit, a timeout and a PowerShell that couldn't run in the spec's words", async () => {
    const said = await failing(answer({ ok: false, error: "Element not found." }, { code: 1 }));
    expect(said.sent).toEqual({ ok: false, message: `PowerShell stopped with "Element not found."` });
    expect(said.status.lastFailure).toEqual({
      at: "2026-12-02T10:00:00.000Z", message: `PowerShell stopped with "Element not found."`, blocked: false,
    });
    expect(said.logged.some((m) => m.includes("didn't go out"))).toBe(true);

    const exited = await failing({ ...OK, code: 1, stderr: "The term 'x' is not recognized.\r\nAt line:1\r\n" });
    expect(exited.sent).toEqual({ ok: false, message: `PowerShell stopped with "The term 'x' is not recognized."` });
    const silent = await failing({ ...OK, code: 3 });
    expect(silent.sent).toEqual({ ok: false, message: "PowerShell exited with code 3." });

    const timedOut = await failing({ ...OK, code: null, timedOut: true });
    expect(timedOut.sent).toEqual({ ok: false, message: "PowerShell didn't finish within 10 seconds." });
    expect(timedOut.status.lastFailure?.blocked).toBe(false);

    const couldntRun = await failing({ ...OK, code: null, error: "spawn powershell.exe ENOENT" });
    expect(couldntRun.sent).toEqual({ ok: false, message: "PowerShell couldn't run: spawn powershell.exe ENOENT" });
  });

  it("clears the failure and sets lastSentAt on the next good send", async () => {
    let fail = true;
    const { sender, tick } = fake({
      respond: (r) => (r.op === "show" && fail ? answer({ ok: false, error: "boom" }, { code: 1 }) : answer({ ok: true })),
    });
    await sender.send(note);
    expect((await sender.status({ fresh: false })).lastFailure).not.toBeNull();
    fail = false;
    tick(5_000);
    expect(await sender.send(note)).toEqual({ ok: true });
    const status = await sender.status({ fresh: false });
    expect(status.lastFailure).toBeNull();
    expect(status.lastSentAt).toBe("2026-12-02T10:00:05.000Z");
  });

  it("reads an answer with no JSON as no answer", () => {
    expect(readAnswer({ ...OK, stdout: "WARNING: something\n" })).toEqual({
      ok: false, message: "PowerShell stopped without an answer.",
    });
  });
});

describe("whether a toast can reach you (How to verify 3, 4)", () => {
  const statusFor = async (json: Record<string, unknown>) => {
    const { sender } = fake({ respond: () => answer(json) });
    return sender.status({ fresh: true });
  };

  it("maps Windows' setting and Do not disturb, on platform windows with canSend and no helper", async () => {
    expect(await statusFor({ ok: true, setting: "on", doNotDisturb: false })).toEqual({
      platform: "windows", canSend: true, helper: null, helperTooOld: false,
      windows: { setting: "on", doNotDisturb: false }, lastFailure: null, lastSentAt: null,
    });
    expect((await statusFor({ ok: true, setting: "off-for-app", doNotDisturb: true })).windows)
      .toEqual({ setting: "off-for-app", doNotDisturb: true });
    expect((await statusFor({ ok: true, setting: "off-for-every-app", doNotDisturb: null })).windows)
      .toEqual({ setting: "off-for-every-app", doNotDisturb: null });
    expect((await statusFor({ ok: true, setting: "DisabledByGroupPolicy" })).windows)
      .toEqual({ setting: "unknown", doNotDisturb: null });
  });

  it("reads a failed status as unknown, and only logs it", async () => {
    const { sender, logged } = fake({ respond: () => answer({ ok: false, error: "Class not registered" }, { code: 1 }) });
    const status = await sender.status({ fresh: true });
    expect(status.windows).toEqual({ setting: "unknown", doNotDisturb: null });
    expect(status.canSend).toBe(true);
    expect(status.lastFailure).toBeNull();
    expect(logged.some((m) => m.includes("Class not registered"))).toBe(true);
  });

  it("reads afresh for fresh: true, and reuses a read under a minute old for a page load and for false", async () => {
    const { sender, ops, tick } = fake();
    const statusReads = () => ops().filter((op) => op === "status").length;
    await sender.status({ fresh: "page" });
    expect(statusReads()).toBe(1);
    await sender.status({ fresh: "page" });
    await sender.status({ fresh: false });
    expect(statusReads()).toBe(1);
    await sender.status({ fresh: true });
    expect(statusReads()).toBe(2);
    tick(30_000);
    await sender.status({ fresh: "page" });
    expect(statusReads()).toBe(2);
    tick(31_000);
    await sender.status({ fresh: false });
    expect(statusReads()).toBe(3);
  });

  it("shares one run between reads at the same time", async () => {
    const { sender, calls } = fake({ held: true });
    const first = sender.status({ fresh: true });
    const second = sender.status({ fresh: true });
    const third = sender.status({ fresh: "page" });
    expect(calls).toHaveLength(1);
    calls[0]!.finish(answer({ ok: true, setting: "off-for-app", doNotDisturb: false }));
    for (const read of await Promise.all([first, second, third])) expect(read.windows?.setting).toBe("off-for-app");
  });
});

describe("withdrawing and pruning (How to verify 2)", () => {
  it("withdraws with the hashed tag in this hive's own group", async () => {
    const { sender, calls } = fake();
    await sender.withdraw("hive-c1");
    expect(calls[0]!.request).toEqual({
      op: "remove", aumid: AUMID, tag: toastTag("hive-c1"), group: hiveGroup("C:\\Users\\me\\.claude-hive\\hive.db"),
    });
  });

  it("prunes this hive's own group, keeping the hashed tags of the waits still current", async () => {
    const { sender, calls } = fake();
    await sender.prune(["hive-c1", "hive-usage-limit"]);
    expect(calls[0]!.request).toEqual({
      op: "prune", aumid: AUMID, group: sender.group, keep: [toastTag("hive-c1"), toastTag("hive-usage-limit")],
    });
  });

  it("runs prune, withdraw and send one at a time in call order, while status and play don't wait", async () => {
    const { sender, calls, ops } = fake({ held: true });
    const pruned = sender.prune([]);
    const withdrawn = sender.withdraw("hive-c1");
    const sent = sender.send(note);
    await settle();
    expect(ops()).toEqual(["prune"]);
    // The status goes past the queue.
    const status = sender.status({ fresh: true });
    await settle();
    expect(ops()).toEqual(["prune", "status"]);
    calls[1]!.finish(answer({ ok: true, setting: "on", doNotDisturb: false }));
    await status;
    calls[0]!.finish(answer({ ok: true, removed: 0 }));
    await pruned;
    await settle();
    expect(ops()).toEqual(["prune", "status", "remove"]);
    calls[2]!.finish(answer({ ok: true }));
    await withdrawn;
    await settle();
    expect(ops()).toEqual(["prune", "status", "remove", "show"]);
    calls[3]!.finish(answer({ ok: true }));
    expect(await sent).toEqual({ ok: true });
  });

  it("only logs a failed withdraw or prune, and leaves lastFailure as it was", async () => {
    const { sender, logged } = fake({
      respond: (r) => (r.op === "status" ? answer({ ok: true, setting: "on" }) : answer({ ok: false, error: "nope" }, { code: 1 })),
    });
    await expect(sender.withdraw("hive-c1")).resolves.toBeUndefined();
    await expect(sender.prune(["hive-c2"])).resolves.toBeUndefined();
    expect((await sender.status({ fresh: false })).lastFailure).toBeNull();
    expect(logged.filter((m) => m.includes(`PowerShell stopped with "nope"`))).toHaveLength(2);
  });
});

describe("WindowsSounds (How to verify 3)", () => {
  /** Sounds on a fake runner: each run is held until the test ends it, or is killed. */
  function sounds() {
    const runs: { file: string; args: string[]; request: Record<string, unknown>; done: (r: RunResult) => void; killed: boolean }[] = [];
    const run: RunKillable = (file, args, _options, done) => {
      const entry = { file, args, request: decode(args), done, killed: false };
      runs.push(entry);
      return {
        kill: () => {
          entry.killed = true;
          // As execFile does: the killed child's callback comes with an error.
          setTimeout(() => done({ ...OK, code: null, timedOut: true }), 0);
        },
      };
    };
    return {
      sounds: new WindowsSounds({ run, systemRoot: "C:\\Windows", script: "C:\\hive\\assets\\windows-toast.ps1" }),
      runs,
    };
  }

  it("lists Email, Messaging and Calendar reminder, and may play those and Windows default", () => {
    const { sounds: s } = sounds();
    expect(s.platform).toBe("windows");
    expect(s.list()).toEqual(["Email", "Messaging", "Calendar reminder"]);
    for (const name of ["Email", "Messaging", "Calendar reminder", "default"]) expect(s.playable(name)).toBe(true);
    for (const name of ["none", "Glass", "email", ""]) expect(s.playable(name)).toBe(false);
  });

  it("plays Email through the script's play op, with Windows' own file as the fallback", async () => {
    const { sounds: s, runs } = sounds();
    const played = s.play("Email");
    expect(runs[0]!.file).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(runs[0]!.request).toEqual({
      op: "play", event: "Notification.Mail", fallback: "C:\\Windows\\Media\\Windows Notify Email.wav",
    });
    runs[0]!.done(answer({ ok: true, played: true }));
    await expect(played).resolves.toEqual({ ok: true });
    const fallback = (sound: string) => {
      const p = s.play(sound);
      const request = runs.at(-1)!.request;
      runs.at(-1)!.done(answer({ ok: true, played: true }));
      return p.then(() => request);
    };
    expect(await fallback("default")).toMatchObject({
      event: "Notification.Default", fallback: "C:\\Windows\\Media\\Windows Notify System Generic.wav",
    });
    expect(await fallback("Messaging")).toMatchObject({ event: "Notification.IM" });
    expect(await fallback("Calendar reminder")).toMatchObject({
      event: "Notification.Reminder", fallback: "C:\\Windows\\Media\\Windows Notify Calendar.wav",
    });
  });

  it("stops a play still running when a newer one starts, and the one cut short answers ok", async () => {
    const { sounds: s, runs } = sounds();
    const first = s.play("Email");
    const second = s.play("Messaging");
    expect(runs[0]!.killed).toBe(true);
    expect(runs[1]!.killed).toBe(false);
    await expect(first).resolves.toEqual({ ok: true });
    runs[1]!.done(answer({ ok: true, played: true }));
    await expect(second).resolves.toEqual({ ok: true });
  });

  it("says when Sound settings set the event to (None), and passes the script's failures on", async () => {
    const { sounds: s, runs } = sounds();
    const none = s.play("Email");
    runs[0]!.done(answer({ ok: true, played: false }));
    await expect(none).resolves.toEqual({
      ok: false, message: "Windows plays no sound for Email: Sound settings set it to (None).",
    });
    const missing = s.play("Calendar reminder");
    runs[1]!.done(answer({ ok: false, error: "Please be sure a sound file exists at the specified location." }, { code: 1 }));
    await expect(missing).resolves.toEqual({
      ok: false, message: `PowerShell stopped with "Please be sure a sound file exists at the specified location."`,
    });
  });
});

describe("windows-toast.ps1", () => {
  const script = defaultWindowsSoundDeps().script;

  it("holds only ASCII bytes and no BOM, since Windows PowerShell reads it in the ANSI code page", () => {
    const bytes = readFileSync(script);
    expect(bytes.length).toBeGreaterThan(0);
    expect([...bytes.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
    const outside = [...bytes].findIndex((b) => b > 0x7f);
    expect(outside).toBe(-1);
  });

  // The real script, on Windows only: an unknown op and the status, never a toast or a sound.
  const run = (request: Record<string, unknown>) => new Promise<{ code: number; stdout: string }>((resolve) => {
    const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
    execFile(powershellPath(systemRoot),
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, encodeRequest(request)],
      { encoding: "buffer", timeout: 30_000, windowsHide: true },
      (error, stdout) => resolve({
        code: error ? Number((error as { code?: unknown }).code ?? -1) : 0,
        stdout: Buffer.from(stdout).toString("utf8"),
      }));
  });

  it.runIf(process.platform === "win32")("answers an unknown op with one UTF-8 JSON line and exit code 1", async () => {
    const { code, stdout } = await run({ op: "nöpe" });
    expect(code).toBe(1);
    const lines = stdout.split(/\r?\n/).filter(Boolean);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({ ok: false, error: "There's no op called 'nöpe'." });
  }, 30_000);

  it.runIf(process.platform === "win32")("answers the status with a known setting and Do not disturb as a boolean or null", async () => {
    const { code, stdout } = await run({ op: "status", aumid: AUMID });
    expect(code).toBe(0);
    const read = JSON.parse(stdout.trim()) as { ok: boolean; setting: string; doNotDisturb: unknown };
    expect(read.ok).toBe(true);
    expect(["on", "off-for-app", "off-for-every-app", "unknown"]).toContain(read.setting);
    expect(read.doNotDisturb === null || typeof read.doNotDisturb === "boolean").toBe(true);
  }, 30_000);
});
