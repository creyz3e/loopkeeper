import { expect, listen, play, test, video } from "./fixtures";

test("changes the key, keeps the speed, and goes back", async ({ page }) => {
  const hear = await listen(page);
  await page.getByRole("button", { name: "Raise the key" }).click();
  await play(page);
  const near = (hz: number) => expect.poll(async () => (await hear()).hz, { timeout: 10_000 }).toBeCloseTo(hz, -0.7);
  await near(466.16); // A4 up one semitone
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Raise the key" }).click();
  await near(523.25); // up three, C5
  expect((await hear()).level).toBeGreaterThan(-40);
  await page.getByRole("button", { name: "Slow down" }).click();
  expect(await video(page, (v) => v.playbackRate)).toBeCloseTo(0.95);
  await near(523.25); // slower, same pitch
  await page.getByRole("button", { name: "Key: +3" }).click();
  await near(440);
  expect((await hear()).level).toBeGreaterThan(-40);
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "Lower the key" }).click();
  await near(220);
});

test("leaves the sound alone until the key changes", async ({ page }) => {
  const hear = await listen(page);
  await play(page);
  await page.getByRole("button", { name: "Slow down" }).click();
  await page.waitForTimeout(800);
  expect((await hear()).level).toBe(-999);
  expect(await video(page, (v) => v.playbackRate)).toBeCloseTo(0.95);
});

test("plays ads untouched", async ({ page }) => {
  const hear = await listen(page);
  await page.getByRole("button", { name: "Raise the key" }).click();
  await play(page);
  await expect.poll(async () => (await hear()).hz).toBeGreaterThan(460);
  await page.locator("#movie_player").evaluate((p) => p.classList.add("ad-showing"));
  await expect.poll(async () => (await hear()).hz).toBeLessThan(445);
  await page.locator("#movie_player").evaluate((p) => p.classList.remove("ad-showing"));
  await expect.poll(async () => (await hear()).hz).toBeGreaterThan(460);
});
