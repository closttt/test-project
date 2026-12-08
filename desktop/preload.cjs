// Мост для веб-части (src/components/DesktopBridge.tsx): веб-часть отдаёт приложению снимок
// задач на сегодня для виджета macOS и получает нажатия из виджета (закрыть / вернуть задачу,
// сменить приоритет). main.cjs проверяет, что всё это идёт со страницы CRM.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("taskManagerDesktop", {
  publishToday: (snapshot) => ipcRenderer.send("publish-today", snapshot),
  onWidgetAction: (callback) => {
    const listener = (_e, action) => callback(action);
    ipcRenderer.on("widget-action", listener);
    ipcRenderer.send("widget-ready");
    return () => ipcRenderer.removeListener("widget-action", listener);
  },
});
