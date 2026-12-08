// Мост для веб-части (src/components/DesktopBridge.tsx): веб-часть отдаёт приложению снимок
// задач на сегодня для виджета macOS и получает нажатия из виджета (закрыть / вернуть задачу,
// сменить приоритет). main.cjs проверяет, что всё это идёт со страницы CRM.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("taskManagerDesktop", {
  publishToday: (snapshot) => ipcRenderer.send("publish-today", snapshot),
  /** MCP (Claude): the app forwards tool calls here; the handler returns the result. */
  onMcpCall: (handler) => {
    const listener = async (_e, msg) => {
      try {
        const result = await handler(msg.name, msg.args);
        ipcRenderer.send("mcp-result", { id: msg.id, ok: true, result });
      } catch (err) {
        ipcRenderer.send("mcp-result", { id: msg.id, ok: false, error: String((err && err.message) || err) });
      }
    };
    ipcRenderer.on("mcp-call", listener);
    ipcRenderer.send("mcp-ready");
    return () => ipcRenderer.removeListener("mcp-call", listener);
  },
  mcp: {
    info: () => ipcRenderer.invoke("mcp-info"),
    setWrite: (on) => ipcRenderer.invoke("mcp-set-write", on),
    connectDesktop: () => ipcRenderer.invoke("mcp-connect-desktop"),
    connectCode: () => ipcRenderer.invoke("mcp-connect-code"),
  },
  onWidgetAction: (callback) => {
    const listener = (_e, action) => callback(action);
    ipcRenderer.on("widget-action", listener);
    ipcRenderer.send("widget-ready");
    return () => ipcRenderer.removeListener("widget-action", listener);
  },
});
