import { describe, expect, it } from "vitest";

import { todayTasks, widgetSnapshot } from "@/lib/todayTasks";
import type { Task } from "@/types";

const TODAY = "2026-12-08";
let n = 0;
function task(p: Partial<Task>): Task {
  n += 1;
  return {
    id: `t${n}`, title: `T${n}`, done: false, important: false, priority: 0, links: [], comments: [],
    recurrence: "none", spentMin: 0, tags: [], subtasks: [], attachments: [], order: n, createdAt: "2026-12-01T00:00:00Z",
    ...p,
  } as Task;
}

describe("todayTasks", () => {
  it("takes today, overdue and running periods; skips future, undated, snoozed, archived", () => {
    const list = todayTasks(
      [
        task({ id: "today", dueDate: TODAY }),
        task({ id: "overdue", dueDate: "2026-12-05" }),
        task({ id: "period", startDate: "2026-12-07", dueDate: "2026-12-10" }),
        task({ id: "future", dueDate: "2026-12-09" }),
        task({ id: "nodate" }),
        task({ id: "snoozed", dueDate: TODAY, snoozedUntil: "2026-12-09" }),
        task({ id: "archived", dueDate: TODAY, archivedAt: "2026-12-08T09:00:00Z" }),
      ],
      TODAY
    ).map((t) => t.id);
    expect(list.sort()).toEqual(["overdue", "period", "today"]);
  });

  it("puts open tasks first, by priority Выс → Ср → Низ → без, then shows today's closed ones", () => {
    const doneToday = new Date(2026, 11, 8, 10).toISOString();
    const list = todayTasks(
      [
        task({ id: "none", dueDate: TODAY, priority: 0 }),
        task({ id: "low", dueDate: TODAY, priority: 3 }),
        task({ id: "high", dueDate: TODAY, priority: 1 }),
        task({ id: "closed", dueDate: TODAY, priority: 1, done: true, completedAt: doneToday }),
        task({ id: "closedYesterday", dueDate: "2026-12-07", done: true, completedAt: new Date(2026, 11, 7, 10).toISOString() }),
      ],
      TODAY
    ).map((t) => t.id);
    expect(list).toEqual(["high", "low", "none", "closed"]);
  });

  it("snapshot counts and flags overdue", () => {
    const s = widgetSnapshot([task({ id: "a", dueDate: "2026-12-01", priority: 2 }), task({ id: "b", dueDate: TODAY })], TODAY);
    expect(s.openCount).toBe(2);
    expect(s.tasks.find((t) => t.id === "a")?.overdue).toBe(true);
    expect(s.tasks.find((t) => t.id === "b")?.overdue).toBe(false);
  });
});
