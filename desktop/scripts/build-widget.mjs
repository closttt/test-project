// Нативная часть: виджет macOS (TodayWidget.appex) и помощник widget-reload.
// Собирается swiftc из Command Line Tools — Xcode не нужен. Результат — build/native/,
// в бандл приложения его кладёт scripts/after-pack.cjs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const appId = pkg.build.appId;
const version = pkg.version;
const native = path.join(root, "native");
const out = path.join(root, "build/native");
const target = "arm64-apple-macos14.0";

fs.rmSync(out, { recursive: true, force: true });
const appex = path.join(out, "TodayWidget.appex/Contents");
fs.mkdirSync(path.join(appex, "MacOS"), { recursive: true });

const swiftc = (args) => execFileSync("xcrun", ["swiftc", "-target", target, "-O", ...args], { stdio: "inherit" });
// Точка входа расширения — _NSExtensionMain (её ставит и Xcode): она настраивает ExtensionFoundation
// и потом зовёт @main виджета. С обычным main расширение падает на старте (brk в
// _EXRunningExtension._shared), и macOS не показывает виджет в галерее.
swiftc([
  "-parse-as-library", "-application-extension",
  "-Xlinker", "-e", "-Xlinker", "_NSExtensionMain",
  path.join(native, "TodayWidget.swift"), "-o", path.join(appex, "MacOS/TodayWidget"),
]);
swiftc([path.join(native, "WidgetReload.swift"), "-o", path.join(out, "widget-reload")]);

fs.writeFileSync(
  path.join(appex, "Info.plist"),
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>${appId}.today-widget</string>
  <key>CFBundleExecutable</key><string>TodayWidget</string>
  <key>CFBundleName</key><string>TodayWidget</string>
  <key>CFBundleDisplayName</key><string>Таск менеджер</string>
  <key>CFBundlePackageType</key><string>XPC!</string>
  <key>CFBundleVersion</key><string>${version}</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`
);
console.log("build/native: TodayWidget.appex + widget-reload готовы");
