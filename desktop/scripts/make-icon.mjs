// Иконка приложения: public/icon.svg → build/icon.icns.
// Под сеткой macOS: квадрат со скруглением занимает 824 из 1024, вокруг — прозрачное поле.
// Рендер — системными qlmanage / sips / iconutil, без лишних зависимостей.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const src = fs.readFileSync(path.resolve(root, "../public/icon.svg"), "utf8");
const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "crm-icon-"));
const svg = path.join(tmp, "icon.svg");
// 512-единичный исходник, масштаб 824/1024 ≈ 0.8047, сдвиг 100/1024 · 512 = 50.
fs.writeFileSync(
  svg,
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">` +
    `<g transform="translate(50 50) scale(0.8047)">${inner}</g></svg>`,
);

execFileSync("qlmanage", ["-t", "-s", "1024", "-o", tmp, svg], { stdio: "ignore" });
const png = path.join(tmp, "icon.svg.png");
if (!fs.existsSync(png)) throw new Error("qlmanage не отрисовал SVG");

const set = path.join(tmp, "icon.iconset");
fs.mkdirSync(set);
for (const size of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const px = size * scale;
    const name = `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`;
    execFileSync("sips", ["-z", String(px), String(px), png, "--out", path.join(set, name)], { stdio: "ignore" });
  }
}
fs.mkdirSync(path.join(root, "build"), { recursive: true });
execFileSync("iconutil", ["-c", "icns", set, "-o", path.join(root, "build/icon.icns")]);
fs.copyFileSync(png, path.join(root, "build/icon.png"));

// Иконка в строке меню: шаблон (чёрный по прозрачному) — macOS сама красит её под тему.
const traySvg = path.join(tmp, "tray.svg");
fs.writeFileSync(
  traySvg,
  `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 36 36">` +
    `<rect x="5" y="5" width="26" height="26" rx="7" fill="none" stroke="#000" stroke-width="3"/>` +
    `<path d="M11.5 18.5l4.5 4.5 8.5-10" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
);
execFileSync("qlmanage", ["-t", "-s", "512", "-o", tmp, traySvg], { stdio: "ignore" });
fs.mkdirSync(path.join(root, "assets"), { recursive: true });
execFileSync("sips", ["-z", "18", "18", path.join(tmp, "tray.svg.png"), "--out", path.join(root, "assets/trayTemplate.png")], { stdio: "ignore" });
execFileSync("sips", ["-z", "36", "36", path.join(tmp, "tray.svg.png"), "--out", path.join(root, "assets/trayTemplate@2x.png")], { stdio: "ignore" });
fs.rmSync(tmp, { recursive: true, force: true });
console.log("build/icon.icns готов");
