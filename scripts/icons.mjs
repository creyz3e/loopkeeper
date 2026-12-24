import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const svg = readFileSync("design/icon.svg", "utf8");
const browser = await chromium.launch();
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Small sizes fill the square, since Chrome's toolbar already adds space around it.
  const view = size === 128 ? svg : svg.replace("0 0 128 128", "6 6 116 116");
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${view}`);
  await page.screenshot({ path: `static/icons/${size}.png`, omitBackground: true });
}
await browser.close();
