import { useEffect, useRef, useState } from "react";

import { localDayStr } from "@/lib/format";
import { runMcpTool } from "@/lib/mcpTools";
import { widgetSnapshot, type WidgetSnapshot } from "@/lib/todayTasks";
import { useData } from "@/store/DataProvider";
import type { Priority } from "@/types";

/** A tap in the native widget: tick a task off, bring it back, or set its priority. */
export interface WidgetAction {
  id: string;
  action: "complete" | "reopen" | `priority:${Priority}`;
}

/** What «Настройки → Claude» shows (desktop/main.cjs → mcpInfo). */
export interface McpInfo {
  command: string;
  write: boolean;
  claudeCode: { installed: boolean; connected: boolean };
  claudeDesktop: { installed: boolean; connected: boolean };
}

declare global {
  interface Window {
    /** Exposed by the macOS desktop app's preload (desktop/preload.cjs); absent in a browser. */
    taskManagerDesktop?: {
      publishToday: (snapshot: WidgetSnapshot) => void;
      /** Older app builds have no widget buttons — hence optional. Returns an unsubscribe. */
      onWidgetAction?: (callback: (action: WidgetAction) => void) => () => void;
      /** MCP (Claude Code / Desktop): the app forwards tool calls; the handler returns the result. */
      onMcpCall?: (handler: (name: string, args: Record<string, unknown>) => unknown) => () => void;
      mcp?: {
        info: () => Promise<McpInfo | null>;
        setWrite: (on: boolean) => Promise<McpInfo | null>;
        connectDesktop: () => Promise<McpInfo | null>;
        connectCode: () => Promise<McpInfo | null>;
      };
    };
  }
}

/**
 * Two-way link with the native macOS widget «Сегодня»:
 *  - on every change to the tasks (and when the day turns) hands the desktop app a small snapshot
 *    of today's list, which it writes to a file the widget reads;
 *  - applies taps made in the widget (circle → done / undone, priority chip → next priority)
 *    through the same store actions as a click in the app, so XP, completion log and cloud sync
 *    behave exactly the same.
 * In a plain browser there is no bridge and this does nothing.
 */
export function DesktopBridge() {
  const { tasks, toggleTask, updateTask, projects, clients, notes, meetings, addTask, addNote } = useData();
  const [day, setDay] = useState(() => localDayStr());
  useEffect(() => {
    if (!window.taskManagerDesktop) return;
    const id = setInterval(() => setDay(localDayStr()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const bridge = window.taskManagerDesktop;
    if (!bridge) return;
    const id = setTimeout(() => bridge.publishToday(widgetSnapshot(tasks, day)), 300);
    return () => clearTimeout(id);
  }, [tasks, day]);

  // Latest state for the handlers without re-subscribing on every change.
  const latest = useRef({ tasks, toggleTask, updateTask, projects, clients, notes, meetings, addTask, addNote });
  latest.current = { tasks, toggleTask, updateTask, projects, clients, notes, meetings, addTask, addNote };

  // Claude (MCP) → the same store actions as a click; see lib/mcpTools.
  useEffect(() => {
    const subscribe = window.taskManagerDesktop?.onMcpCall;
    if (!subscribe) return;
    return subscribe((name, args) => runMcpTool(latest.current, name, args));
  }, []);
  useEffect(() => {
    const subscribe = window.taskManagerDesktop?.onWidgetAction;
    if (!subscribe) return;
    return subscribe(({ id, action }) => {
      const { tasks: list, toggleTask: toggle, updateTask: update } = latest.current;
      const task = list.find((t) => t.id === id);
      if (!task) return;
      if (action === "complete" || action === "reopen") {
        // Desired state, not a blind flip: a repeated tap never undoes itself.
        if (task.done !== (action === "complete")) toggle(id);
        return;
      }
      const p = Number(action.slice("priority:".length));
      if (p === 0 || p === 1 || p === 2 || p === 3) update(id, { priority: p });
    });
  }, []);

  return null;
}
