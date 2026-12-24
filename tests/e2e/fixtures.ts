import { chromium, test as base, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve("dist");
const file = (name: string) => readFileSync(resolve("tests/e2e/pages", name));
/** The rules youtube.com sent on 2026-12-24. They block scripts from blob: addresses. */
const CSP = [
  "script-src 'unsafe-eval' 'self' 'unsafe-inline' https://www.google.com https://*.youtube.com https://*.google.com https://*.gstatic.com https://*.googleapis.com",
  "require-trusted-types-for 'script'",
  "base-uri 'self';object-src 'none';script-src 'report-sample' 'nonce-PAGE' 'unsafe-inline' 'strict-dynamic' https: http: 'unsafe-eval'",
].join(", ");

export const test = base.extend<{ context: BrowserContext; page: Page; extensionId: string }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      viewport: { width: 1280, height: 1000 },
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    await context.route("https://www.youtube.com/**", (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/tone.webm") return route.fulfill({ body: file("tone.webm"), contentType: "video/webm" });
      return route.fulfill({
        body: file("watch.html"),
        contentType: "text/html",
        headers: { "content-security-policy": CSP },
      });
    });
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    const page = await context.newPage();
    await page.goto("https://www.youtube.com/watch?v=aaaaaaaaaaa");
    await use(page);
  },
  extensionId: async ({ context }, use) => {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const { targetInfos } = await cdp.send("Target.getTargets");
    await page.close();
    void targetInfos;
    // Unpacked extensions get an id made from their folder's path.
    const { createHash } = await import("node:crypto");
    const hex = createHash("sha256").update(dist).digest("hex").slice(0, 32);
    await use([...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(""));
  },
});
export const expect = test.expect;

export const video = <T>(page: Page, read: (v: HTMLVideoElement) => T) => page.locator("video").evaluate(read as never) as Promise<T>;
export const play = (page: Page) => page.locator("video").evaluate((v: HTMLVideoElement) => v.play());

/** Listens to what the extension sends to the speakers and reports the loudest frequency. */
export async function listen(page: Page): Promise<() => Promise<{ hz: number; level: number }>> {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const worlds: { id: number; origin: string; name: string }[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context }) => worlds.push(context));
  await cdp.send("Runtime.enable");
  const world = worlds.find((w) => w.origin.startsWith("chrome-extension://"));
  if (!world) throw new Error("Content script not found");
  const run = async (expression: string) => {
    const got = await cdp.send("Runtime.evaluate", { expression, contextId: world.id, returnByValue: true });
    if (got.exceptionDetails) throw new Error(JSON.stringify(got.exceptionDetails));
    return got.result.value;
  };
  await run(`{
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        globalThis.tap ??= new AnalyserNode(this.context, { fftSize: 32768, smoothingTimeConstant: 0 });
        connect.call(this, globalThis.tap);
      }
      return connect.call(this, to, ...rest);
    };
  }`);
  return async () =>
    (await run(`(() => {
      if (!globalThis.tap) return { hz: 0, level: -999 };
      const bins = new Float32Array(tap.frequencyBinCount);
      tap.getFloatFrequencyData(bins);
      let best = 0;
      bins.forEach((v, i) => { if (v > bins[best]) best = i; });
      return { hz: best * tap.context.sampleRate / tap.fftSize, level: bins[best] };
    })()`)) as { hz: number; level: number };
}
