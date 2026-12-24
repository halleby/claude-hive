// The picture History keeps of the mockup you said Good to (docs/changelog/2026-12-23-the-picked-mockup-keeps-its-picture.md).
// The pages are drawn in the installed Chrome, headless, with no way out: every request is answered from the mockup's
// folder, and any other address, a socket included, finds nothing.
import { createRequire } from "node:module";

/** Takes the picture of a mockup's page. `file` gives a path of the folder as a file on disk, or null when it isn't one. */
export interface MockupCamera {
  take(page: string, file: (path: string) => string | null): Promise<Buffer>;
}

/** What the camera uses of playwright-core, which comes with the tester's browser (@playwright/mcp). */
interface Playwright {
  chromium: { launch(options: Record<string, unknown>): Promise<Browser> };
}
export interface Browser {
  newContext(options: Record<string, unknown>): Promise<Context>;
  close(): Promise<void>;
}
export interface Context {
  route(url: string, handler: (route: Route) => Promise<void>): Promise<void>;
  newPage(): Promise<Page>;
}
interface Route {
  request(): { url(): string };
  fulfill(options: Record<string, unknown>): Promise<void>;
  abort(): Promise<void>;
}
export interface Page {
  on(event: "pageerror" | "console", handler: (what: unknown) => void): void;
  goto(url: string, options: Record<string, unknown>): Promise<unknown>;
  evaluate(script: string): Promise<unknown>;
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  waitForTimeout(ms: number): Promise<void>;
  screenshot(options: Record<string, unknown>): Promise<Buffer>;
}

const ORIGIN = "http://mockup.invalid";
const WIDTH = 1280;
const HEIGHT = 800;
/** A long page is cut here, so a picture stays a picture. */
const MAX_HEIGHT = 4000;
/** Long, since the spec writer and the setup start at the same moment. */
const TIMEOUT_MS = 60_000;

/** The mockup file a request asks for, or null for another address or a path that doesn't decode. */
export function shotPath(url: string): string | null {
  try {
    const at = new URL(url);
    return at.origin === ORIGIN ? decodeURIComponent(at.pathname.slice(1)) : null;
  } catch {
    return null;
  }
}

/** The installed Google Chrome, or Microsoft Edge where there's no Chrome. Nothing is downloaded. */
export class ChromeCamera implements MockupCamera {
  async take(page: string, file: (path: string) => string | null): Promise<Buffer> {
    // No host resolves, so a socket the page opens past the routes goes nowhere either.
    const browser = await launchBrowser(["--host-resolver-rules=MAP * ~NOTFOUND"]);
    try {
      const context = await browser.newContext({
        viewport: { width: WIDTH, height: HEIGHT }, serviceWorkers: "block", acceptDownloads: false, reducedMotion: "reduce",
      });
      await context.route("**/*", async (route) => {
        const path = shotPath(route.request().url());
        if (path === null) return route.abort();
        const found = file(path);
        return found ? route.fulfill({ path: found }) : route.fulfill({ status: 404, body: "" });
      });
      const tab = await context.newPage();
      await tab.goto(`${ORIGIN}/${page.split("/").map(encodeURIComponent).join("/")}`, { waitUntil: "load", timeout: TIMEOUT_MS });
      const height = Number(await tab.evaluate("document.documentElement.scrollHeight"));
      if (height > HEIGHT) await tab.setViewportSize({ width: WIDTH, height: Math.min(height, MAX_HEIGHT) });
      await tab.waitForTimeout(300); // what the page draws after its load, and after the new height
      return await tab.screenshot({ type: "png", animations: "disabled", timeout: TIMEOUT_MS });
    } finally {
      await browser.close();
    }
  }
}

/** The installed Google Chrome, or Microsoft Edge where there's no Chrome, headless. Nothing is downloaded. */
export async function launchBrowser(args: string[] = []): Promise<Browser> {
  const require = createRequire(import.meta.url);
  const { chromium } = createRequire(require.resolve("@playwright/mcp/package.json"))("playwright-core") as Playwright;
  const options = { headless: true, timeout: TIMEOUT_MS, args };
  try {
    return await chromium.launch({ ...options, channel: "chrome" });
  } catch (error) {
    try {
      return await chromium.launch({ ...options, channel: "msedge" });
    } catch {
      throw error;
    }
  }
}
