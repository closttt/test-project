// «Таск менеджер» для macOS — оболочка Electron вокруг задеплоенной CRM.
// Сервер (вход, Gmail, Notion, ИИ) остаётся на Vercel: приложение открывает тот же адрес,
// поэтому данные и сессия — те же, что и в браузере, а каждый деплой сразу виден в приложении.
//
// Внутреннее имя бандла — латиницей («Task Manager»): с кириллицей в CFBundleName Electron 45
// падает на старте (проверено 08.12.2026). Русское имя Finder/Dock берут из ru.lproj/InfoPlist.strings.
//
// Три поверхности:
//  - основное окно — вся CRM;
//  - панель «Сегодня» (/widget) — маленькое окно без рамки: задачи на день, приоритет справа,
//    всё правится на месте; открывается из строки меню, из виджета и по ⌥⌘T;
//  - нативный виджет macOS (native/TodayWidget.swift) — читает снимок задач, который сюда
//    присылает веб-часть (preload → ipc "publish-today"), и открывает панель по клику.
const { app, BrowserWindow, Menu, Tray, shell, nativeTheme, session, ipcMain, globalShortcut, nativeImage, screen } = require("electron");
const { execFile } = require("child_process");
const path = require("path");
const fs = require("fs");

const config = require("./config.json");
// APP_URL may carry a start path (e.g. …/v2 for the new interface); the panel and the widget
// routes always hang off the site root, so they use APP_ORIGIN.
const APP_URL = (process.env.CRM_URL || config.appUrl).replace(/\/$/, "");
const APP_ORIGIN = new URL(APP_URL).origin;
const APP_NAME = "Таск менеджер";
const PROTOCOL = "taskmanager";

app.setName(APP_NAME);
// Папка данных — латиницей и постоянная: от неё зависят вход, localStorage и размеры окон.
app.setPath("userData", path.join(app.getPath("appData"), "Task Manager"));
// Сюда пишется снимок для виджета; виджету (песочница) открыт на чтение только этот каталог.
const WIDGET_DIR = path.join(app.getPath("appData"), "Task Manager Widget");

// Вход через Google идёт прямо в окне: без этих хостов OAuth улетел бы во внешний браузер,
// и токен остался бы там, а не в приложении.
const IN_APP_HOSTS = [/^accounts\.google\.com$/, /^accounts\.youtube\.com$/, /(^|\.)google\.[a-z.]+$/];

const isAppUrl = (url) => {
  try {
    return new URL(url).origin === APP_ORIGIN;
  } catch {
    return false;
  }
};
const isInAppUrl = (url) => {
  try {
    const u = new URL(url);
    if (u.origin === APP_ORIGIN) return true;
    return u.protocol === "https:" && IN_APP_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
};
const openOutside = (url) => {
  if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
};

// ── Настройки и размеры окон между запусками ──
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
let state = { main: { width: 1440, height: 900 }, panel: { width: 380, height: 560 }, panelOnTop: false, panelOpen: false };
try {
  state = { ...state, ...JSON.parse(fs.readFileSync(stateFile(), "utf8")) };
} catch {}
let saveTimer;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(state));
    } catch {}
  }, 300);
}
/** Saved x/y only if the window would land on a connected display: the bounds may come from a
 *  monitor that is unplugged now, and Electron would open the window off-screen. */
function onScreen(s) {
  if (typeof s.x !== "number" || typeof s.y !== "number") return {};
  const visible = screen.getAllDisplays().some(({ workArea: a }) => {
    const w = Math.min(s.x + s.width, a.x + a.width) - Math.max(s.x, a.x);
    const h = Math.min(s.y + s.height, a.y + a.height) - Math.max(s.y, a.y);
    return w >= 100 && h >= 50;
  });
  return visible ? { x: s.x, y: s.y } : {};
}
function trackBounds(win, key) {
  const update = () => {
    if (win.isDestroyed()) return;
    state[key] = { ...win.getNormalBounds(), maximized: win.isMaximized() };
    saveState();
  };
  win.on("resize", update);
  win.on("move", update);
}

let mainWindow = null;
let panelWindow = null;
let tray = null;
let quitting = false;

// ── Общее поведение окон с CRM ──
function wireWebContents(win) {
  const wc = win.webContents;
  // Ссылки «в новой вкладке»: страницы CRM — в основное окно, превью файлов (blob:) — в своём
  // окне, всё остальное — в браузере по умолчанию.
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("blob:") || url.startsWith("data:")) return { action: "allow" };
    if (isAppUrl(url)) showMain(url);
    else openOutside(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    if (url.startsWith("file:")) return;
    if (!isInAppUrl(url)) {
      e.preventDefault();
      openOutside(url);
    }
  });
  // Нет сети — своя страница «нет подключения» вместо белого экрана.
  wc.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* ABORTED */ || !isAppUrl(url)) return;
    win.loadFile(path.join(__dirname, "offline.html"), { query: { url } });
  });
}

const webPreferences = {
  // The CRM window usually sits hidden and still has to apply taps from the widget and publish
  // the new snapshot at once — Chromium's background timer throttling delayed that by minutes.
  backgroundThrottling: false,
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  spellcheck: true,
  preload: path.join(__dirname, "preload.cjs"),
};

function createMain({ show = true } = {}) {
  const s = state.main;
  const win = new BrowserWindow({
    ...onScreen(s),
    width: s.width,
    height: s.height,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: APP_NAME,
    backgroundColor: "#0a0a0a",
    webPreferences,
  });
  if (s.maximized) win.maximize();
  if (show) win.once("ready-to-show", () => win.show());
  trackBounds(win, "main");
  wireWebContents(win);
  // Закрытие окна прячет его, а не убивает: CRM продолжает работать в фоне и обновлять виджет.
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
  win.loadURL(APP_URL);
  return win;
}

function showMain(url) {
  // «Все задачи» in the panel links to the site root: that means the start screen.
  if (url && isAppUrl(url) && new URL(url).pathname === "/") url = APP_URL;
  if (!mainWindow) mainWindow = createMain({ show: false });
  if (url && isAppUrl(url) && mainWindow.webContents.getURL() !== url) mainWindow.loadURL(url);
  // Opening the app (dock, widget, second launch) always lands in the new interface: a window
  // that got to the classic UI («/») on its own — offline boot on a stale cached build — goes back.
  else if (!url) {
    const current = mainWindow.webContents.getURL();
    if (isAppUrl(current) && !new URL(current).pathname.startsWith(new URL(APP_URL).pathname)) mainWindow.loadURL(APP_URL);
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createPanel() {
  const s = state.panel;
  const win = new BrowserWindow({
    ...onScreen(s),
    width: s.width,
    height: s.height,
    minWidth: 300,
    minHeight: 320,
    show: false,
    frame: false,
    title: "Сегодня",
    backgroundColor: "#0a0a0a",
    alwaysOnTop: state.panelOnTop,
    fullscreenable: false,
    webPreferences,
  });
  trackBounds(win, "panel");
  wireWebContents(win);
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.on("show", () => {
    state.panelOpen = true;
    saveState();
    buildTrayMenu();
  });
  win.on("hide", () => {
    state.panelOpen = false;
    saveState();
    buildTrayMenu();
  });
  win.on("closed", () => {
    if (panelWindow === win) panelWindow = null;
  });
  // Esc прячет панель.
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "Escape" && !input.meta && !input.alt) {
      win.hide();
    }
  });
  return win;
}

/** Показать панель «Сегодня»; query — "?add=1" или "?task=<id>" из виджета. */
function showPanel(query = "") {
  if (!panelWindow) panelWindow = createPanel();
  const url = `${APP_ORIGIN}/widget${query}`;
  const current = panelWindow.webContents.getURL();
  if (!current || query || !current.startsWith(`${APP_ORIGIN}/widget`)) panelWindow.loadURL(url);
  panelWindow.show();
  panelWindow.focus();
}

/** The start URL with ?add=1 — the v2 app opens quick add on it. */
function withAdd(url) {
  const u = new URL(url);
  u.searchParams.set("add", "1");
  return u.toString();
}

/** ⌥⌘T and the menu items that used to toggle the panel now bring up the app. */
function showToday() {
  showMain(APP_URL);
}

function togglePanel() {
  if (panelWindow && panelWindow.isVisible() && panelWindow.isFocused()) panelWindow.hide();
  else showPanel();
}

// ── Виджет macOS: снимок задач → файл → «перерисуй» ──
let lastSnapshot = "";
let reloadTimer = null;
let widgetAddon;
/** native/WidgetReloadAddon.swift; кладётся в Contents/Resources (after-pack), в `npm start` его нет. */
function widgetCenter() {
  if (widgetAddon === undefined) {
    try {
      widgetAddon = require(path.join(process.resourcesPath, "widget-reload.node"));
    } catch {
      widgetAddon = null;
    }
  }
  return widgetAddon;
}
function reloadWidget() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => widgetCenter()?.reload(), 600);
}

function isSnapshot(s) {
  return (
    s && typeof s === "object" && s.version === 1 && typeof s.date === "string" && Array.isArray(s.tasks) &&
    s.tasks.length <= 50 &&
    s.tasks.every((t) => t && typeof t.id === "string" && typeof t.title === "string" && Number.isInteger(t.priority) && typeof t.done === "boolean")
  );
}

ipcMain.on("publish-today", (e, snapshot) => {
  const from = e.senderFrame?.url ?? "";
  if (!isAppUrl(from) || !isSnapshot(snapshot)) return;
  // В очереди есть нажатия из виджета, и окно вот-вот их применит — этот снимок ещё без них,
  // а виджет уже показал результат. Без подписанного окна (старая веб-часть) не ждём.
  if (consumers.size && pendingActions().length) return;
  const { updatedAt, ...meaningful } = snapshot;
  const key = JSON.stringify(meaningful);
  if (key === lastSnapshot) return;
  lastSnapshot = key;
  try {
    fs.mkdirSync(WIDGET_DIR, { recursive: true });
    const file = path.join(WIDGET_DIR, "today.json");
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(snapshot));
    fs.renameSync(`${file}.tmp`, file);
    reloadWidget();
  } catch {}
});

// ── Нажатия в виджете: native пишет команды в actions/, CRM применяет их ──
const ACTIONS_DIR = path.join(WIDGET_DIR, "actions");
const ACTION_RE = /^(complete|reopen|priority:[0-3])$/;
/** Окна, где веб-часть подписалась на команды (preload → "widget-ready"). */
const consumers = new Set();

function pendingActions() {
  try {
    return fs.readdirSync(ACTIONS_DIR).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return [];
  }
}

function flushWidgetActions() {
  const files = pendingActions();
  if (!files.length) return;
  // Одного окна хватает: второе получит правку через storage-событие (DataProvider).
  const target = mainWindow && consumers.has(mainWindow.webContents) ? mainWindow.webContents : [...consumers][0];
  if (!target || target.isDestroyed()) return; // CRM ещё грузится — применим после "widget-ready"
  for (const f of files) {
    const file = path.join(ACTIONS_DIR, f);
    try {
      const cmd = JSON.parse(fs.readFileSync(file, "utf8"));
      // Нажатие старше 10 минут (приложение было закрыто) не применяем: задача могла
      // поменяться на телефоне, а запоздалая галочка удивит.
      const fresh = Date.now() - Number(cmd.at) < 10 * 60 * 1000;
      if (fresh && typeof cmd.id === "string" && ACTION_RE.test(cmd.action)) target.send("widget-action", { id: cmd.id, action: cmd.action });
    } catch {}
    try {
      fs.unlinkSync(file);
    } catch {}
  }
}

ipcMain.on("widget-ready", (e) => {
  if (!isAppUrl(e.senderFrame?.url ?? "")) return;
  const wc = e.sender;
  if (!consumers.has(wc)) {
    consumers.add(wc);
    // После перезагрузки страницы подписки уже нет, пока она не придёт снова. Только
    // did-navigate (новый документ): did-start-loading срабатывает и на pushState, то есть на
    // каждом переходе внутри CRM, — окно выпадало из подписчиков навсегда (08.12.2026).
    wc.on("did-navigate", () => consumers.delete(wc));
    wc.once("destroyed", () => consumers.delete(wc));
  }
  flushWidgetActions();
});

function watchWidgetActions() {
  try {
    fs.mkdirSync(ACTIONS_DIR, { recursive: true });
    let t;
    fs.watch(ACTIONS_DIR, () => {
      clearTimeout(t);
      t = setTimeout(flushWidgetActions, 120);
    });
  } catch {}
}

// ── MCP: Claude Code / Claude Desktop работают с задачами через приложение ──
// mcp/server.cjs (запускается бинарником приложения в режиме Node) шлёт вызовы сюда, на
// 127.0.0.1:<port> с токеном из mcp.json; окно CRM выполняет их своим хранилищем (DesktopBridge).
const http = require("http");
const crypto = require("crypto");
const os = require("os");
const MCP_NAME = "taskmanager";
const MCP_FILE = () => path.join(app.getPath("userData"), "mcp.json");
const WRITE_TOOLS = new Set(["add_task", "update_task", "complete_task", "add_note"]);
let mcpState = { port: 0, token: crypto.randomBytes(24).toString("hex"), write: true };
try {
  const prev = JSON.parse(fs.readFileSync(MCP_FILE(), "utf8"));
  if (typeof prev.write === "boolean") mcpState.write = prev.write;
} catch {}
function saveMcp() {
  try {
    fs.writeFileSync(MCP_FILE(), JSON.stringify(mcpState), { mode: 0o600 });
  } catch {}
}

/** Окна, где веб-часть готова выполнять вызовы MCP (preload → "mcp-ready"). */
const mcpConsumers = new Set();
const mcpPending = new Map();
ipcMain.on("mcp-ready", (e) => {
  if (!isAppUrl(e.senderFrame?.url ?? "")) return;
  const wc = e.sender;
  if (mcpConsumers.has(wc)) return;
  mcpConsumers.add(wc);
  wc.on("did-navigate", () => mcpConsumers.delete(wc)); // не did-start-loading — см. widget-ready
  wc.once("destroyed", () => mcpConsumers.delete(wc));
});
ipcMain.on("mcp-result", (_e, msg) => {
  const p = msg && mcpPending.get(msg.id);
  if (!p) return;
  mcpPending.delete(msg.id);
  clearTimeout(p.timer);
  if (msg.ok) p.resolve(msg.result);
  else p.reject(new Error(msg.error || "Ошибка в приложении"));
});

async function mcpTarget() {
  if (!mainWindow) mainWindow = createMain({ show: false });
  for (let i = 0; i < 60; i++) {
    const wc = mainWindow && consumersFirst(mcpConsumers, mainWindow.webContents);
    if (wc) return wc;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("CRM ещё загружается — повторите через пару секунд");
}
function consumersFirst(set, preferred) {
  if (set.has(preferred)) return preferred;
  return [...set][0];
}

async function mcpCall(name, args) {
  if (WRITE_TOOLS.has(name) && !mcpState.write) throw new Error("Доступ на запись выключен в настройках «Таск менеджера»");
  const wc = await mcpTarget();
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      mcpPending.delete(id);
      reject(new Error("CRM не ответила за 20 с"));
    }, 20000);
    mcpPending.set(id, { resolve, reject, timer });
    wc.send("mcp-call", { id, name, args });
  });
}

function startMcpServer() {
  const server = http.createServer((req, res) => {
    const reply = (code, body) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST" || req.url !== "/call") return reply(404, { error: "not found" });
    const auth = req.headers.authorization || "";
    const good = Buffer.from(`Bearer ${mcpState.token}`);
    const got = Buffer.from(auth);
    if (got.length !== good.length || !crypto.timingSafeEqual(got, good)) return reply(401, { error: "bad token" });
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 1e6) req.destroy();
    });
    req.on("end", async () => {
      try {
        const { name, args } = JSON.parse(body || "{}");
        const result = await mcpCall(String(name), args && typeof args === "object" ? args : {});
        reply(200, { result });
      } catch (e) {
        reply(400, { error: String((e && e.message) || e) });
      }
    });
  });
  server.listen(0, "127.0.0.1", () => {
    mcpState.port = server.address().port;
    saveMcp();
  });
  app.on("will-quit", () => {
    server.close();
    mcpState.port = 0;
    saveMcp();
  });
}

// Что показать и что сделать в «Настройки → Claude».
const MCP_SERVER_PATH = () => (app.isPackaged ? path.join(process.resourcesPath, "mcp", "server.cjs") : path.join(__dirname, "mcp", "server.cjs"));
const MCP_ENTRY = () => ({ command: process.execPath, args: [MCP_SERVER_PATH()], env: { ELECTRON_RUN_AS_NODE: "1" } });
const CLAUDE_DESKTOP_CONFIG = () => path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
const CLAUDE_CODE_CONFIG = () => path.join(os.homedir(), ".claude.json");
const quote = (s) => `"${String(s).replace(/(["\\$`])/g, "\\$1")}"`;
const claudeCodeCommand = () => `claude mcp add ${MCP_NAME} -s user -e ELECTRON_RUN_AS_NODE=1 -- ${quote(process.execPath)} ${quote(MCP_SERVER_PATH())}`;
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
function claudeCli() {
  const candidates = [path.join(os.homedir(), ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", path.join(os.homedir(), ".claude", "local", "claude")];
  return candidates.find((p) => fs.existsSync(p));
}
function mcpInfo() {
  const desktop = readJson(CLAUDE_DESKTOP_CONFIG());
  const code = readJson(CLAUDE_CODE_CONFIG());
  return {
    command: claudeCodeCommand(),
    write: mcpState.write,
    claudeCode: { installed: !!claudeCli(), connected: !!code?.mcpServers?.[MCP_NAME] },
    claudeDesktop: { installed: fs.existsSync("/Applications/Claude.app") || !!desktop, connected: !!desktop?.mcpServers?.[MCP_NAME] },
  };
}
ipcMain.handle("mcp-info", (e) => (isAppUrl(e.senderFrame?.url ?? "") ? mcpInfo() : null));
ipcMain.handle("mcp-set-write", (e, on) => {
  if (!isAppUrl(e.senderFrame?.url ?? "")) return null;
  mcpState.write = !!on;
  saveMcp();
  return mcpInfo();
});
ipcMain.handle("mcp-connect-desktop", (e) => {
  if (!isAppUrl(e.senderFrame?.url ?? "")) return null;
  const file = CLAUDE_DESKTOP_CONFIG();
  const cfg = readJson(file) || {};
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
  cfg.mcpServers = { ...(cfg.mcpServers || {}), [MCP_NAME]: MCP_ENTRY() };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  return mcpInfo();
});
ipcMain.handle("mcp-connect-code", (e) => {
  if (!isAppUrl(e.senderFrame?.url ?? "")) return null;
  const cli = claudeCli();
  if (!cli) throw new Error("Claude Code не найден — скопируйте команду и выполните её в терминале");
  return new Promise((resolve, reject) => {
    execFile(cli, ["mcp", "add", MCP_NAME, "-s", "user", "-e", "ELECTRON_RUN_AS_NODE=1", "--", process.execPath, MCP_SERVER_PATH()], (err, _out, stderr) => {
      if (err && !/already exists/i.test(String(stderr))) reject(new Error(String(stderr || err.message).trim()));
      else resolve(mcpInfo());
    });
  });
});

// ── Ссылки taskmanager:// из виджета ──
function handleDeepLink(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  if (u.protocol !== `${PROTOCOL}:`) return;
  // Owner, 08.12.2026: the widget never opens the small «Сегодня» panel — it brings up the app
  // itself on its start screen («Сегодня»); «+» opens quick add there.
  const what = u.hostname;
  if (what === "add") showMain(withAdd(APP_URL));
  else showMain(APP_URL);
}
let pendingDeepLink = null;
app.on("open-url", (e, url) => {
  e.preventDefault();
  if (app.isReady()) handleDeepLink(url);
  else pendingDeepLink = url;
});

// ── Строка меню ──
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, "assets", "trayTemplate.png"));
  img.setTemplateImage(true);
  return img;
}

function setLoginItem(open) {
  app.setLoginItemSettings({ openAtLogin: open, openAsHidden: true });
}

function buildTrayMenu() {
  if (!tray) return;
  const login = app.getLoginItemSettings().openAtLogin;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Сегодня", accelerator: "Alt+Command+T", click: showToday },
      { label: "Новая задача", click: () => showMain(withAdd(APP_URL)) },
      { label: `Открыть ${APP_NAME}`, click: () => showMain() },
      { type: "separator" },
      { label: "Запускать при входе в систему", type: "checkbox", checked: login, click: (item) => setLoginItem(item.checked) },
      { type: "separator" },
      { label: `Завершить ${APP_NAME}`, role: "quit" },
    ])
  );
}

function buildMenu() {
  const nav = (fn) => () => {
    const wc = BrowserWindow.getFocusedWindow()?.webContents;
    if (wc) fn(wc);
  };
  const template = [
    {
      label: APP_NAME,
      submenu: [
        { role: "about", label: "О программе" },
        { type: "separator" },
        { role: "services", label: "Службы" },
        { type: "separator" },
        { role: "hide", label: `Скрыть «${APP_NAME}»` },
        { role: "hideOthers", label: "Скрыть остальные" },
        { role: "unhide", label: "Показать все" },
        { type: "separator" },
        { role: "quit", label: "Завершить" },
      ],
    },
    {
      label: "Правка",
      submenu: [
        { role: "undo", label: "Отменить" },
        { role: "redo", label: "Повторить" },
        { type: "separator" },
        { role: "cut", label: "Вырезать" },
        { role: "copy", label: "Копировать" },
        { role: "paste", label: "Вставить" },
        { role: "pasteAndMatchStyle", label: "Вставить без форматирования" },
        { role: "selectAll", label: "Выбрать все" },
      ],
    },
    {
      label: "Вид",
      submenu: [
        { label: "Обновить", accelerator: "CmdOrCtrl+R", click: nav((wc) => (isAppUrl(wc.getURL()) ? wc.reload() : wc.loadURL(new URL(wc.getURL()).searchParams.get("url") || APP_URL))) },
        { label: "Назад", accelerator: "CmdOrCtrl+[", click: nav((wc) => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack()) },
        { label: "Вперёд", accelerator: "CmdOrCtrl+]", click: nav((wc) => wc.navigationHistory.canGoForward() && wc.navigationHistory.goForward()) },
        { label: "Открыть в браузере", accelerator: "CmdOrCtrl+Shift+O", click: nav((wc) => openOutside(isAppUrl(wc.getURL()) ? wc.getURL() : APP_URL)) },
        { type: "separator" },
        { role: "resetZoom", label: "Реальный размер" },
        { role: "zoomIn", label: "Увеличить" },
        { role: "zoomOut", label: "Уменьшить" },
        { type: "separator" },
        { role: "togglefullscreen", label: "Полноэкранный режим" },
        { role: "toggleDevTools", label: "Инструменты разработчика" },
      ],
    },
    {
      label: "Окно",
      submenu: [
        { label: "Сегодня", accelerator: "Alt+Command+T", click: showToday },
        { label: APP_NAME, accelerator: "CmdOrCtrl+0", click: () => showMain() },
        { type: "separator" },
        { role: "minimize", label: "Свернуть" },
        { role: "zoom", label: "Изменить масштаб" },
        { role: "close", label: "Закрыть окно" },
        { type: "separator" },
        { role: "front", label: "Все окна — на передний план" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Одна копия приложения: второй запуск просто поднимает окно.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const link = argv.find((a) => a.startsWith(`${PROTOCOL}://`));
    if (link) handleDeepLink(link);
    else showMain();
  });

  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark";
    if (!app.isDefaultProtocolClient(PROTOCOL)) app.setAsDefaultProtocolClient(PROTOCOL);

    // Без «Electron/…» в user agent: Google не пускает встроенные браузеры на свою форму входа.
    // Заодно убираем токен «<имя приложения>/<версия>»: в нём кириллица, а заголовок должен быть ASCII.
    const ua = session.defaultSession
      .getUserAgent()
      .replace(/\s?Electron\/\S+/, "")
      .replace(/(\(KHTML, like Gecko\)) .*? (Chrome\/)/, "$1 $2");
    session.defaultSession.setUserAgent(ua);
    app.userAgentFallback = ua;

    // Уведомления и буфер обмена — разрешить, остальное (камера, гео и т.п.) — нет.
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      cb(["notifications", "clipboard-read", "clipboard-sanitized-write", "fullscreen"].includes(permission) && isAppUrl(wc.getURL()));
    });

    buildMenu();
    tray = new Tray(trayIcon());
    tray.setToolTip(APP_NAME);
    buildTrayMenu();
    globalShortcut.register("Alt+Command+T", showToday);
    watchWidgetActions();
    startMcpServer();

    // При входе в систему — тихо: окно CRM живёт скрытым (обновляет виджет), на экране ничего.
    const atLogin = app.getLoginItemSettings().wasOpenedAtLogin || process.argv.includes("--hidden");
    mainWindow = createMain({ show: !atLogin && !pendingDeepLink });
    if (pendingDeepLink) handleDeepLink(pendingDeepLink);
    state.panelOpen = false;
    pendingDeepLink = null;

    // Скрытое окно не узнаёт о правках с телефона (CRM подтягивает облако при фокусе) —
    // раз в 15 минут перезагружаем его, чтобы виджет не отставал.
    // Окно, однажды ушедшее в прежний интерфейс («/»), оставалось в нём навсегда: перезагрузка
    // держала адрес. Скрытое окно вне новой версии возвращаем на стартовый экран (владелец, 09.12.2026).
    const startPath = new URL(APP_URL).pathname;
    setInterval(() => {
      if (!mainWindow || mainWindow.isVisible()) return;
      const current = mainWindow.webContents.getURL();
      if (!isAppUrl(current)) return;
      if (new URL(current).pathname.startsWith(startPath)) mainWindow.webContents.reload();
      else mainWindow.loadURL(APP_URL);
    }, 15 * 60 * 1000);
  });

  // Клик по иконке в доке открывает основное окно.
  app.on("activate", () => showMain());
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
