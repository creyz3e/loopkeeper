// Makes the pictures for the store and the website from the real extension.
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve("dist");
const read = (name) => readFileSync(resolve("tests/e2e/pages", name));
const id = [...createHash("sha256").update(dist).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
mkdirSync("store", { recursive: true });
mkdirSync("site/img", { recursive: true });

// A drawn guitar neck stands in for the video.
const strings = [0, 1, 2, 3, 4, 5].map((i) => `<rect x="0" y="${168 + i * 38}" width="1600" height="${1.6 + i * 0.7}" fill="#d9c9a4"/>`).join("");
const frets = [90, 330, 556, 770, 972, 1162, 1342, 1512].map((x) => `<rect x="${x}" y="150" width="5" height="226" fill="#a8977a"/>`).join("");
const dots = [[210, 1], [443, 3], [663, 2], [663, 4], [871, 3], [1067, 1]].map(([x, s], i) => `<circle cx="${x}" cy="${169 + s * 38}" r="17" fill="${i === 3 ? "#ffc53d" : "#f3e7cb"}"/>`).join("");
const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 526" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="526" fill="#1b2a2f"/><rect y="150" width="1600" height="226" fill="#4a2f22"/>${frets}<circle cx="663" cy="263" r="9" fill="#cdbb95"/><circle cx="1067" cy="263" r="9" fill="#cdbb95"/>${strings}${dots}</svg>`;
const artUrl = `data:image/svg+xml;base64,${Buffer.from(art).toString("base64")}`;

const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
await context.route("https://www.youtube.com/**", (route) =>
  route.request().url().endsWith(".webm")
    ? route.fulfill({ body: read("tone.webm"), contentType: "video/webm" })
    : route.fulfill({ body: read("watch.html"), contentType: "text/html" }),
);

const songs = [
  ["ccccccccccc", "Autumn Ballad (piano tutorial)", "Marta at the Keys", { speed: 60, loops: [{ name: "Left hand", start: 5, end: 9 }, { name: "Bridge", start: 20, end: 28 }] }],
  ["ddddddddddd", "Harbor Lights, karaoke version", "Sing Along Club", { semitones: -3 }],
  ["eeeeeeeeeee", "Fingerstyle study no. 4", "Six String Notebook", { trainer: { on: true, from: 60, to: 100, step: 5, every: 2 }, loops: [{ name: "Run", start: 5, end: 9 }] }],
  ["fffffffffff", "Funk groove in E minor, drumless", "Pocket Practice", { speed: 85, semitones: 2 }],
];
const popup = await context.newPage();
await popup.setViewportSize({ width: 360, height: 440 });
await popup.goto(`chrome-extension://${id}/popup.html`);
await popup.evaluate((list) => chrome.storage.local.set(Object.fromEntries(list.map(([key, title, channel, rest], i) => [
  `song:${key}`, { id: key, title, channel, duration: 200, updatedAt: 1e12 - i, ...rest },
]))), songs);

const page = await context.newPage();
await page.goto("https://www.youtube.com/watch?v=aaaaaaaaaaa");
await page.evaluate((src) => {
  const image = document.createElement("div");
  image.style.cssText = `position:absolute;inset:0;border-radius:12px;background:url(${src}) center/cover`;
  const player = document.querySelector("#movie_player");
  player.style.position = "relative";
  player.append(image);
  document.querySelector("#comment").remove();
}, artUrl);
const button = (name) => page.getByRole("button", { name });
const panel = page.locator("loopkeeper-panel");
await button("Raise the key").click();
await button("Raise the key").click();
for (let i = 0; i < 5; i++) await button("Slow down").click();
await button("More").click();
const drag = async (from, to, name) => {
  const box = await page.locator('[data-id="track"]').boundingBox();
  const x = (t) => box.x + (t / 60) * box.width;
  await page.mouse.move(x(from), box.y + 20);
  await page.mouse.down();
  await page.mouse.move(x((from + to) / 2), box.y + 20);
  await page.mouse.move(x(to), box.y + 20);
  await page.mouse.up();
  await page.getByLabel("Name").fill(name);
  await page.keyboard.press("Enter");
};
await drag(4, 12, "Intro");
await drag(41, 53, "Turnaround");
await drag(21, 34, "Solo");
await page.locator("video").evaluate((v) => void (v.currentTime = 27));
await page.waitForTimeout(700);
await page.mouse.move(2, 2);

const shot = async (locator, path, clip) => {
  if (!clip) return locator.screenshot({ path });
  const box = await locator.boundingBox();
  await page.screenshot({ path, clip: { x: box.x + (clip.x ?? 0), y: box.y + (clip.y ?? 0), width: clip.width ?? box.width, height: clip.height } });
};
await shot(panel, "site/img/panel.png");
await page.screenshot({ path: "store/page.png", clip: { x: 0, y: 0, width: 1280, height: 800 } });
const trainer = page.locator(".trainer");
await page.getByLabel("Speed up as I repeat").check();
await page.waitForTimeout(100);
await page.mouse.move(2, 2);
await shot(panel, "store/trainer-panel.png");

// Narrower panel, so the cropped pictures stay readable.
await page.setViewportSize({ width: 900, height: 1000 });
await page.waitForTimeout(200);
const size = async (locator) => (await locator.boundingBox());
await page.getByLabel("Speed up as I repeat").uncheck();
await page.waitForTimeout(100);
const track = await size(page.locator('[data-id="track"]'));
const chips = await size(page.locator(".row"));
await page.screenshot({ path: "site/img/loop.png", clip: { x: track.x - 12, y: track.y - 8, width: track.width + 24, height: chips.y + chips.height - track.y + 18 } });
await page.getByLabel("Speed up as I repeat").check();
await page.waitForTimeout(100);
const tr = await size(trainer);
await page.screenshot({ path: "site/img/trainer.png", clip: { x: tr.x - 12, y: tr.y - 12, width: tr.width + 24, height: tr.height + 24 } });
await button(/^Looping/).click();
await button("Speed:").click();
for (let i = 0; i < 5; i++) await button("Lower the key").click();
await page.waitForTimeout(100);
await page.mouse.move(2, 2);
const top = await size(page.locator(".top"));
await page.screenshot({ path: "site/img/key.png", clip: { x: top.x - 10, y: top.y - 8, width: top.width + 20, height: 52 } });

await popup.bringToFront();
await popup.reload();
await popup.waitForTimeout(300);
const height = await popup.evaluate(() => document.body.scrollHeight);
await popup.setViewportSize({ width: 360, height });
await popup.screenshot({ path: "store/popup.png" });
await context.close();

// Store pictures: exact sizes, no transparency.
const browser = await chromium.launch();
const data = (path) => `data:image/png;base64,${readFileSync(path).toString("base64")}`;
const icon = `data:image/svg+xml;base64,${readFileSync("design/icon.svg").toString("base64")}`;
const slide = async (path, width, height, body) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>*{box-sizing:border-box;margin:0}body{width:${width}px;height:${height}px;overflow:hidden;background:#ffc53d;color:#2b1d00;font-family:"Avenir Next",Inter,"Segoe UI",system-ui,sans-serif}h1{font-weight:700;letter-spacing:-.025em;line-height:1.06}img{display:block}</style>${body}`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await page.screenshot({ path });
  await page.close();
};
const wide = (title, image) => `<div style="padding:64px 64px 0"><h1 style="font-size:60px;max-width:1000px">${title}</h1><img src="${data(image)}" style="width:1152px;margin-top:48px;border-radius:18px;box-shadow:0 18px 50px #2b1d0055"></div>`;
await slide("store/1-practice.png", 1280, 800, wide("Practice any song on YouTube", "store/page.png"));
await slide("store/2-loops.png", 1280, 800, wide("Loop the hard part and speed up as you improve", "store/trainer-panel.png"));
await slide("store/3-songs.png", 1280, 800, `<div style="display:flex;align-items:center;gap:80px;padding:0 90px;height:800px"><h1 style="font-size:64px;flex:1">Every song opens the way you left it</h1><img src="${data("store/popup.png")}" style="width:520px;border-radius:18px;box-shadow:0 18px 50px #2b1d0055"></div>`);
await slide("store/promo-small.png", 440, 280, `<div style="display:flex;flex-direction:column;justify-content:center;height:280px;padding:0 36px;gap:16px"><img src="${icon}" style="width:64px;filter:invert(0);outline:0;border-radius:16px;box-shadow:0 0 0 3px #2b1d00"><h1 style="font-size:40px">Loopkeeper</h1><p style="font-size:20px;font-weight:500">Change key, slow down, loop.</p></div>`);
const page2 = await browser.newPage({ viewport: { width: 128, height: 128 } });
await page2.setContent(`<style>*{margin:0}img{width:128px;height:128px;display:block}</style><img src="${icon}">`);
await page2.screenshot({ path: "store/store-icon-128.png", omitBackground: true });
await browser.close();
