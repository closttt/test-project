// Нативная часть: виджет macOS (TodayWidget.appex) и модуль widget-reload.node (обновить виджет).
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
  "-module-name", "TodayWidget", "-parse-as-library", "-application-extension",
  "-Xlinker", "-e", "-Xlinker", "_NSExtensionMain",
  path.join(native, "TodayWidget.swift"), "-o", path.join(appex, "MacOS/TodayWidget"),
]);
// Модуль Node для главного процесса — см. комментарий в WidgetReloadAddon.swift.
swiftc([
  "-emit-library", "-import-objc-header", path.join(native, "napi.h"),
  "-Xlinker", "-undefined", "-Xlinker", "dynamic_lookup",
  path.join(native, "WidgetReloadAddon.swift"), "-o", path.join(out, "widget-reload.node"),
]);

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
// ── Метаданные App Intents ──
// Кнопки в виджете (TaskActionIntent) работают, только если система знает намерение из
// Contents/Resources/Metadata.appintents. Обычно его пишет appintentsmetadataprocessor из Xcode;
// без Xcode — пишем сами, по образцу виджета «Напоминаний» (одно действие, два строковых
// параметра). Имена должны совпадать с TodayWidget.swift и -module-name выше.
const MODULE = "TodayWidget";
const INTENT = "TaskActionIntent";
const mangled = `${MODULE.length}${MODULE}${INTENT.length}${INTENT}V`;
const text = (key) => ({ alternatives: [], key });
const stringType = { primitive: { wrapper: { typeIdentifier: 0 } } };
const param = (name, title) => ({
  capabilities: 0,
  dynamicOptionsSupport: 0,
  inputConnectionBehavior: 0,
  isInput: false,
  isOptional: false,
  name,
  resolvableInputTypes: [{ kindValue: 0, valueType: stringType }],
  title: text(title),
  typeSpecificMetadata: [],
  valueType: stringType,
});
const actionsdata = {
  actions: {
    [INTENT]: {
      assistantDefinedSchemas: [],
      assistantDefinedSchemaTraits: [],
      authenticationPolicy: 0,
      availabilityAnnotations: { LNPlatformNameWildcard: { introducedVersion: "*" } },
      descriptionMetadata: { descriptionText: text("Closes, reopens or reprioritises a task from the widget."), searchKeywords: [] },
      effectiveBundleIdentifiers: [],
      fullyQualifiedTypeName: `${MODULE}.${INTENT}`,
      identifier: INTENT,
      isAuthPolExplicit: false,
      isDiscoverable: false,
      mangledTypeName: mangled,
      mangledTypeNameByBundleIdentifier: {},
      mangledTypeNameByBundleIdentifierV2: {},
      mangledTypeNameV2: mangled,
      openAppWhenRun: false,
      outputFlags: 0,
      parameters: [param("taskID", "Task"), param("action", "Action")],
      presentationStyle: 0,
      requiredCapabilities: [],
      supportedModes: 1,
      systemProtocolMetadata: [],
      systemProtocolMetadataV2: [],
      systemProtocols: [],
      title: text("Задача из виджета"),
      typeSpecificMetadata: [],
      visibilityMetadata: { assistantOnly: false, isDiscoverable: false },
    },
  },
  assistantEntities: [],
  assistantIntentNegativePhrases: [],
  assistantIntents: [],
  autoShortcuts: [],
  entities: {},
  enums: [],
  generator: { name: "xcode-tools", version: "27A225b" },
  negativePhrases: [],
  queries: {},
  shortcutTileColor: 14,
  version: 1,
};
const meta = path.join(appex, "Resources/Metadata.appintents");
fs.mkdirSync(meta, { recursive: true });
fs.writeFileSync(path.join(meta, "extract.actionsdata"), JSON.stringify(actionsdata));
fs.writeFileSync(path.join(meta, "version.json"), JSON.stringify({ toolsVersion: "27A225b", version: "3.0" }, null, 2));

console.log("build/native: TodayWidget.appex (+ Metadata.appintents) + widget-reload.node готовы");
