import { describe, expect, it, vi } from "vitest";

import { runMcpTool, type McpContext } from "@/lib/mcpTools";
import type { Project, Task } from "@/types";

const TODAY = "2026-12-08";
let n = 0;
const task = (p: Partial<Task>): Task =>
  ({
    id: `t${++n}`, title: `T${n}`, done: false, important: false, priority: 0, links: [], comments: [], recurrence: "none",
    spentMin: 0, tags: [], subtasks: [], attachments: [], order: n, createdAt: "2026-12-01T00:00:00Z", ...p,
  }) as Task;
const project = (id: string, name: string, clientId?: string): Project => ({ id, name, clientId, status: "active", createdAt: "2026-12-01T00:00:00Z" });

function ctx(tasks: Task[], projects: Project[] = []): McpContext {
  return {
    tasks,
    projects,
    clients: [{ id: "c1", name: "Клиника" } as McpContext["clients"][number]],
    notes: [],
    meetings: [],
    addTask: vi.fn(() => "new-id"),
    updateTask: vi.fn(),
    toggleTask: vi.fn(),
    addNote: vi.fn(() => "note-id"),
  };
}

describe("runMcpTool", () => {
  const projects = [project("p1", "Поляна АО", "c1"), project("p2", "Личный сайт")];

  it("get_today returns today's and overdue tasks", () => {
    const c = ctx([task({ id: "a", dueDate: TODAY }), task({ id: "b", dueDate: "2026-12-01" }), task({ id: "c", dueDate: "2026-12-20" })], projects);
    const r = runMcpTool(c, "get_today", {}, TODAY) as { tasks: { id: string }[] };
    expect(r.tasks.map((t) => t.id).sort()).toEqual(["a", "b"]);
  });

  it("list_tasks filters by project name and due", () => {
    const c = ctx([task({ id: "a", projectId: "p1" }), task({ id: "b", projectId: "p2", dueDate: TODAY }), task({ id: "c" })], projects);
    const byProject = runMcpTool(c, "list_tasks", { project: "поляна" }, TODAY) as { tasks: { id: string; client: string }[] };
    expect(byProject.tasks.map((t) => t.id)).toEqual(["a"]);
    expect(byProject.tasks[0].client).toBe("Клиника");
    const backlog = runMcpTool(c, "list_tasks", { due: "none" }, TODAY) as { tasks: { id: string }[] };
    expect(backlog.tasks.map((t) => t.id).sort()).toEqual(["a", "c"]);
    const inbox = runMcpTool(c, "list_tasks", { project: "inbox" }, TODAY) as { tasks: { id: string }[] };
    expect(inbox.tasks.map((t) => t.id)).toEqual(["c"]);
  });

  it("add_task resolves project, due and priority", () => {
    const c = ctx([], projects);
    runMcpTool(c, "add_task", { title: "Смета", project: "Личный", due: "tomorrow", priority: "high" }, TODAY);
    expect(c.addTask).toHaveBeenCalledWith(expect.objectContaining({ title: "Смета", projectId: "p2", dueDate: "2026-12-09", priority: 1, done: false }));
  });

  it("complete_task toggles only when the state differs", () => {
    const c = ctx([task({ id: "a" }), task({ id: "b", done: true })]);
    runMcpTool(c, "complete_task", { id: "a" }, TODAY);
    runMcpTool(c, "complete_task", { id: "b" }, TODAY);
    expect(c.toggleTask).toHaveBeenCalledTimes(1);
    expect(c.toggleTask).toHaveBeenCalledWith("a");
  });

  it("update_task can clear the date and move to inbox", () => {
    const c = ctx([task({ id: "a", dueDate: TODAY, projectId: "p1" })], projects);
    runMcpTool(c, "update_task", { id: "a", due: null, project: null }, TODAY);
    expect(c.updateTask).toHaveBeenCalledWith("a", expect.objectContaining({ dueDate: undefined, projectId: undefined }));
  });

  it("rejects bad input with a readable error", () => {
    const c = ctx([], projects);
    expect(() => runMcpTool(c, "add_task", { title: "x", due: "next week" }, TODAY)).toThrow(/YYYY-MM-DD/);
    expect(() => runMcpTool(c, "add_task", { title: "x", project: "Нет такого" }, TODAY)).toThrow(/не найден/);
    expect(() => runMcpTool(c, "nope", {}, TODAY)).toThrow(/Неизвестный/);
  });
});
