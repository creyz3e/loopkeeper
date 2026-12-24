import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
cpSync("static", "dist", { recursive: true });
await build({
  entryPoints: ["src/content.ts", "src/popup.ts"],
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome116",
  loader: { ".css": "text" },
  charset: "utf8",
});
// The pitch shifter registers itself when Chrome loads it as an audio worklet.
cpSync("node_modules/signalsmith-stretch/SignalsmithStretch.mjs", "dist/pitch-worklet.js");
cpSync("THIRD-PARTY.txt", "dist/THIRD-PARTY.txt");
