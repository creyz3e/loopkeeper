import type { Page } from "@playwright/test";
import { expect, play, test, video } from "./fixtures";

const seek = (page: Page, t: number) => page.locator("video").evaluate((v: HTMLVideoElement, at) => void (v.currentTime = at), t);
const now = (page: Page) => video(page, (v) => v.currentTime);
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });

/** Drags across the timeline from one time to another. The test video lasts 60 seconds. */
async function drag(page: Page, from: number, to: number) {
  const box = (await page.locator('[data-id="track"]').boundingBox())!;
  const x = (t: number) => box.x + (t / 60) * box.width;
  await page.mouse.move(x(from), box.y + 20);
  await page.mouse.down();
  await page.mouse.move(x((from + to) / 2), box.y + 20);
  await page.mouse.move(x(to), box.y + 20);
  await page.mouse.up();
}

test("loops a part marked with the buttons", async ({ page }) => {
  await button(page, "Add a loop").click();
  await seek(page, 10);
  await button(page, "Start here").click();
  await seek(page, 11);
  await button(page, "End here").click();
  await expect(button(page, "Loop 1").first()).toBeVisible();
  await play(page);
  const seen: number[] = [];
  for (let i = 0; i < 50; i++) {
    seen.push(await now(page));
    await page.waitForTimeout(50);
  }
  expect(Math.max(...seen)).toBeLessThan(11.12);
  expect(Math.min(...seen)).toBeGreaterThan(9.9);
  await expect(button(page, /Looping Loop 1 ×[2-9]/)).toBeVisible();
  await button(page, /Looping/).click();
  await expect.poll(() => now(page)).toBeGreaterThan(11.3);
});

test("drags out a loop, then adjusts it", async ({ page }) => {
  await button(page, "More").click();
  await drag(page, 20, 30);
  const start = page.getByLabel("Loop start");
  await expect(start).toHaveValue(/0:(19\.[89]|20\.[0-2])/);
  // A new loop starts playing right away, wherever the song was.
  await expect.poll(() => now(page)).toBeGreaterThan(19.7);
  await drag(page, 30, 40); // the right edge
  await expect(page.getByLabel("Loop end")).toHaveValue(/0:(39\.\d|40\.\d)/);
  await expect(page.locator(".chip")).toHaveCount(1);
  await start.fill("0:21.5");
  await start.press("Enter");
  await button(page, "Start 0.1 seconds later").click();
  await expect(start).toHaveValue("0:21.6");
  await start.fill("nonsense");
  await start.press("Enter");
  await expect(start).toHaveValue("0:21.6");
  await button(page, "Delete loop").click();
  await expect(page.locator(".chip")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(start).toHaveValue("0:21.6");
});

test("a click on the timeline jumps there", async ({ page }) => {
  await button(page, "More").click();
  await drag(page, 45, 45);
  await expect.poll(() => now(page)).toBeCloseTo(45, 0);
  await expect(page.locator(".chip")).toHaveCount(0);
});

test("speeds up as you repeat", async ({ page }) => {
  await button(page, "More").click();
  await seek(page, 5);
  await button(page, "Start here").click();
  await seek(page, 5.5);
  await button(page, "End here").click();
  await page.getByLabel("Speed up as I repeat").check();
  await expect.poll(() => video(page, (v) => v.playbackRate)).toBeCloseTo(0.6);
  await page.getByLabel("Repeats before each step").fill("1");
  await page.getByLabel("Percent added each time").fill("20");
  await page.getByLabel("Percent added each time").press("Enter");
  await play(page);
  await expect.poll(() => video(page, (v) => v.playbackRate), { timeout: 10_000 }).toBeCloseTo(1);
  await page.waitForTimeout(1500);
  expect(await video(page, (v) => v.playbackRate)).toBeCloseTo(1);
});

test("rests between repeats", async ({ page }) => {
  await button(page, "More").click();
  await seek(page, 5);
  await button(page, "Start here").click();
  await seek(page, 5.5);
  await button(page, "End here").click();
  await page.getByLabel("Pause between repeats").selectOption("1");
  await play(page);
  await expect.poll(() => video(page, (v) => v.paused)).toBe(true);
  await expect.poll(() => video(page, (v) => v.paused), { timeout: 3000 }).toBe(false);
});

test("remembers each song, and keeps other videos normal", async ({ page, context, extensionId }) => {
  await button(page, "Raise the key").click();
  await button(page, "Slow down").click();
  await button(page, "Slow down").click();
  await button(page, "More").click();
  await drag(page, 20, 30);
  await page.getByLabel("Name").fill("Solo k m f");
  await page.getByLabel("Name").press("Enter");
  expect(await page.evaluate(() => (window as unknown as { keys: string[] }).keys)).toEqual([]);

  await page.evaluate(() => (window as never as { go(id: string, t: string): void }).go("bbbbbbbbbbb", "A cooking video"));
  await expect(button(page, "Key: original")).toBeVisible();
  await expect.poll(() => video(page, (v) => v.playbackRate)).toBe(1);
  await expect(page.locator(".chip")).toHaveCount(0);

  await page.goto("https://www.youtube.com/watch?v=aaaaaaaaaaa");
  await expect(button(page, "Key: +1")).toBeVisible();
  await expect.poll(() => video(page, (v) => v.playbackRate)).toBeCloseTo(0.9);
  await expect(button(page, "Looping Solo k m f")).toBeVisible();

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByRole("link", { name: "Report a problem" })).toHaveAttribute("href", /\/help#contact$/);
  await expect(popup.getByRole("listitem")).toHaveCount(1);
  await expect(popup.getByRole("listitem")).toContainText("Slow Blues Backing Track in A");
  await expect(popup.getByRole("listitem")).toContainText("Key +1 · 90% speed · 1 loop");
  await popup.getByRole("button", { name: /^Remove/ }).click();
  await expect(popup.getByText("No songs yet.")).toBeVisible();
  await expect(button(page, "Key: original")).toBeVisible();
  await popup.getByRole("button", { name: "Undo" }).click();
  await expect(button(page, "Key: +1")).toBeVisible();
});

test("follows YouTube's own speed menu without saving the video", async ({ page, context, extensionId }) => {
  await expect(button(page, "Speed: 100")).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator("video").evaluate((v: HTMLVideoElement) => void (v.playbackRate = 1.5));
  await expect(button(page, "Speed: 150")).toBeVisible();
  await page.evaluate(() => (window as never as { go(id: string, t: string): void }).go("bbbbbbbbbbb", "Another talk"));
  await page.waitForTimeout(1200);
  expect(await video(page, (v) => v.playbackRate)).toBe(1.5);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(popup.getByText("No songs yet.")).toBeVisible();
});

test("keyboard shortcuts work, except while typing", async ({ page }) => {
  await expect(button(page, "Key: original")).toBeVisible();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(button(page, "Key: +1")).toBeVisible();
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await expect(button(page, "Speed: 95")).toBeVisible();
  await seek(page, 8);
  await page.keyboard.press("Shift+A");
  await seek(page, 12);
  await page.keyboard.press("Shift+B");
  await expect(button(page, "Looping Loop 1")).toBeVisible();
  await page.keyboard.press("Shift+L");
  await expect(button(page, /^Loop$/)).toBeVisible();
  await page.locator("#comment").focus();
  await page.keyboard.press("Shift+L");
  await expect(page.locator("#comment")).toHaveValue("L");
  await expect(button(page, /^Loop$/)).toBeVisible();
});

test("can hide on videos that aren't saved", async ({ page, context, extensionId }) => {
  await expect(button(page, "Key: original")).toBeVisible();
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.getByLabel("Show the bar under every video").uncheck();
  await expect(page.locator("loopkeeper-panel")).toHaveCount(0);
});

test("saves and loads a backup", async ({ page, context, extensionId }) => {
  await button(page, "Raise the key").click();
  await page.waitForTimeout(700);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const [download] = await Promise.all([popup.waitForEvent("download"), popup.getByRole("button", { name: "Save a backup" }).click()]);
  const path = await download.path();
  await popup.getByRole("button", { name: /^Remove/ }).click();
  await expect(popup.getByText("No songs yet.")).toBeVisible();
  await popup.locator("#file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: (await import("node:fs")).readFileSync(path) });
  await expect(popup.getByRole("listitem")).toHaveCount(1);
  await popup.locator("#file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(popup.getByText("That file isn't a Loopkeeper backup.")).toBeVisible();
});
