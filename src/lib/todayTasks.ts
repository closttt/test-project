import { localDayStr } from "@/lib/format";
import { PRIORITY_RANK } from "@/lib/taskOrder";
import { hasRange } from "@/lib/weekBoard";
import type { Priority, Task } from "@/types";

/**
 * «Сегодня» for the desktop widget and its panel: everything that stands on today — due today,
 * overdue (it does not disappear just because the day passed), or a running period that covers
 * today — plus what was closed today, so the day's progress stays visible. Open tasks first,
 * then by priority (Выс → Ср → Низ → без), then by the user's own order.
 */
export function todayTasks(tasks: Task[], today = localDayStr()): Task[] {
  const open = tasks.filter(
    (t) =>
      !t.done &&
      !t.archivedAt &&
      // Snoozed relative to the same `today`, not the wall clock (isSnoozed reads the clock).
      !(t.snoozedUntil && t.snoozedUntil > today) &&
      !!t.dueDate &&
      (t.dueDate <= today || (hasRange(t) && t.startDate! <= today))
  );
  const closed = tasks.filter(
    (t) => t.done && !t.archivedAt && !!t.completedAt && localDayStr(new Date(t.completedAt)) === today
  );
  const byPriority = (a: Task, b: Task) =>
    (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3) || a.order - b.order;
  return [...open.sort(byPriority), ...closed.sort(byPriority)];
}

/** What the native macOS widget reads (desktop app writes it to a file — see desktop/main.cjs). */
export interface WidgetSnapshot {
  version: 1;
  date: string;
  updatedAt: string;
  openCount: number;
  doneCount: number;
  tasks: { id: string; title: string; priority: Priority; done: boolean; overdue: boolean }[];
}

export function widgetSnapshot(tasks: Task[], today = localDayStr()): WidgetSnapshot {
  const list = todayTasks(tasks, today);
  return {
    version: 1,
    date: today,
    updatedAt: new Date().toISOString(),
    openCount: list.filter((t) => !t.done).length,
    doneCount: list.filter((t) => t.done).length,
    tasks: list.slice(0, 20).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      done: t.done,
      overdue: !t.done && !!t.dueDate && t.dueDate < today,
    })),
  };
}
