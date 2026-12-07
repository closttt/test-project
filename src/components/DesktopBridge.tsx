import { useEffect, useState } from "react";

import { localDayStr } from "@/lib/format";
import { widgetSnapshot, type WidgetSnapshot } from "@/lib/todayTasks";
import { useData } from "@/store/DataProvider";

declare global {
  interface Window {
    /** Exposed by the macOS desktop app's preload (desktop/preload.cjs); absent in a browser. */
    taskManagerDesktop?: { publishToday: (snapshot: WidgetSnapshot) => void };
  }
}

/**
 * Feeds the native macOS widget «Сегодня»: on every change to the tasks (and when the day turns)
 * hands the desktop app a small snapshot of today's list, which it writes to a file the widget
 * reads. In a plain browser there is no bridge and this does nothing.
 */
export function DesktopBridge() {
  const { tasks } = useData();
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
  return null;
}
