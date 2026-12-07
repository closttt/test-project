// Мост для веб-части (src/components/DesktopBridge.tsx): единственное, что она может сказать
// приложению, — свежий снимок задач на сегодня для виджета macOS. main.cjs проверяет, что
// сообщение пришло со страницы CRM и что это именно снимок.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("taskManagerDesktop", {
  publishToday: (snapshot) => ipcRenderer.send("publish-today", snapshot),
});
