// electron-builder afterPack: кладёт в бандл виджет (Contents/PlugIns/TodayWidget.appex) и
// модуль обновления виджета (Contents/Resources/widget-reload.node), затем подписывает всё ad-hoc,
// изнутри наружу. Подпись нужна: без неё macOS не загрузит расширение виджета. --deep не
// используется — он переподписал бы виджет без его entitlements (песочница + чтение снимка).
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const sign = (target, extra = []) => execFileSync("codesign", ["--force", "--sign", "-", ...extra, target], { stdio: "inherit" });

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const root = path.resolve(__dirname, "..");
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const native = path.join(root, "build/native");
  if (!fs.existsSync(path.join(native, "TodayWidget.appex"))) throw new Error("Нет build/native — запусти npm run widget");

  const plugins = path.join(app, "Contents/PlugIns");
  fs.mkdirSync(plugins, { recursive: true });
  fs.cpSync(path.join(native, "TodayWidget.appex"), path.join(plugins, "TodayWidget.appex"), { recursive: true });
  const addon = path.join(app, "Contents/Resources/widget-reload.node");
  fs.copyFileSync(path.join(native, "widget-reload.node"), addon);

  const frameworks = path.join(app, "Contents/Frameworks");
  for (const item of fs.readdirSync(frameworks)) sign(path.join(frameworks, item));
  sign(addon);
  sign(path.join(plugins, "TodayWidget.appex"), ["--entitlements", path.join(root, "native/widget.entitlements")]);
  sign(app);
};
