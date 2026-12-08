import { addDays, localDayStr } from "@/lib/format";
import { isSnoozed } from "@/lib/taskGrouping";
import { PRIORITY_RANK } from "@/lib/taskOrder";
import { todayTasks } from "@/lib/todayTasks";
import type { Client, Meeting, Note, Priority, Project, Task } from "@/types";

/**
 * The tools Claude calls through MCP (desktop/mcp/server.cjs → the desktop app → here). They run on
 * the live store with the same actions as clicks in the app, so cloud sync, the widget and the open
 * windows all stay in step. Reads return plain JSON; writes return what they changed. Nothing here
 * deletes anything.
 */
export interface McpContext {
  tasks: Task[];
  projects: Project[];
  clients: Client[];
  notes: Note[];
  meetings: Meeting[];
  addTask: (input: { title: string; done: boolean; projectId?: string; dueDate?: string; priority?: Priority; description?: string; subtaskTitles?: string[] }) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  addNote: (input: { title: string; body: string; pinned: boolean; linkedProjectId?: string }) => string;
}

type Args = Record<string, unknown>;

const PRIO_NAME: Record<number, string> = { 0: "none", 1: "high", 2: "medium", 3: "low" };
const PRIO_VALUE: Record<string, Priority> = { none: 0, high: 1, medium: 2, low: 3 };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);

function parsePriority(v: unknown): Priority | undefined {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (!(s in PRIO_VALUE)) throw new Error(`priority: одно из high / medium / low / none, а не «${s}»`);
  return PRIO_VALUE[s];
}

/** today / tomorrow / YYYY-MM-DD → YYYY-MM-DD; null → null (clear). */
function parseDue(v: unknown, today: string): string | null | undefined {
  if (v === null) return null;
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (s === "today" || s === "сегодня") return today;
  if (s === "tomorrow" || s === "завтра") return addDays(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  throw new Error(`due: YYYY-MM-DD, today или tomorrow, а не «${s}»`);
}

/** Project by id or by name (exact, then a unique partial match). "inbox" = no project. */
function findProject(ctx: McpContext, ref: unknown): Project | "inbox" | undefined {
  const s = str(ref);
  if (!s) return undefined;
  if (["inbox", "входящие"].includes(s.toLowerCase())) return "inbox";
  const byId = ctx.projects.find((p) => p.id === s);
  if (byId) return byId;
  const low = s.toLowerCase();
  const exact = ctx.projects.filter((p) => p.name.toLowerCase() === low && !p.archivedAt);
  if (exact.length === 1) return exact[0];
  const part = ctx.projects.filter((p) => p.name.toLowerCase().includes(low) && !p.archivedAt);
  if (part.length === 1) return part[0];
  if (part.length > 1) throw new Error(`Проект «${s}» неоднозначен: ${part.map((p) => p.name).join(", ")}`);
  throw new Error(`Проект «${s}» не найден. Есть: ${ctx.projects.filter((p) => !p.archivedAt).map((p) => p.name).join(", ") || "—"}`);
}

function taskOut(ctx: McpContext, t: Task, today: string) {
  const project = t.projectId ? ctx.projects.find((p) => p.id === t.projectId) : undefined;
  const client = project?.clientId ? ctx.clients.find((c) => c.id === project.clientId) : undefined;
  return {
    id: t.id,
    title: t.title,
    project: project?.name ?? null,
    client: client?.name ?? null,
    due: t.dueDate ?? null,
    priority: PRIO_NAME[t.priority] ?? "none",
    done: t.done,
    overdue: !t.done && !!t.dueDate && t.dueDate < today,
    ...(t.description ? { description: t.description } : {}),
    ...(t.subtasks?.length ? { subtasks: t.subtasks.map((s) => ({ title: s.title, done: s.done })) } : {}),
  };
}

const byPriority = (a: Task, b: Task) => (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3) || a.order - b.order;
const matches = (q: string | undefined, ...fields: (string | undefined)[]) => !q || fields.some((f) => f?.toLowerCase().includes(q.toLowerCase()));

export function runMcpTool(ctx: McpContext, name: string, args: Args = {}, today = localDayStr()): unknown {
  const live = ctx.tasks.filter((t) => !t.archivedAt);
  switch (name) {
    case "get_today": {
      const list = todayTasks(ctx.tasks, today);
      const meetings = ctx.meetings.filter((m) => m.date === today).sort((a, b) => a.time.localeCompare(b.time));
      return {
        date: today,
        tasks: list.map((t) => taskOut(ctx, t, today)),
        meetings: meetings.map((m) => ({ id: m.id, title: m.title, time: m.time, durationMin: m.durationMin, done: !!m.done, url: m.url ?? null })),
      };
    }
    case "list_tasks": {
      const status = str(args.status) ?? "open";
      const due = str(args.due) ?? "any";
      const q = str(args.query);
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(500, args.limit)) : 50;
      const proj = findProject(ctx, args.project);
      const weekEnd = addDays(today, 7);
      const list = live
        .filter((t) => (status === "all" ? true : status === "done" ? t.done : !t.done))
        .filter((t) => (proj === undefined ? true : proj === "inbox" ? !t.projectId : t.projectId === proj.id))
        .filter((t) => {
          if (due === "today") return t.dueDate === today;
          if (due === "overdue") return !!t.dueDate && t.dueDate < today && !t.done;
          if (due === "week") return !!t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd;
          if (due === "none") return !t.dueDate && !isSnoozed(t);
          return true;
        })
        .filter((t) => matches(q, t.title, t.description))
        .sort(byPriority);
      return { total: list.length, tasks: list.slice(0, limit).map((t) => taskOut(ctx, t, today)) };
    }
    case "list_projects": {
      const withArchived = args.include_archived === true;
      return {
        projects: ctx.projects
          .filter((p) => withArchived || !p.archivedAt)
          .map((p) => ({
            id: p.id,
            name: p.name,
            client: (p.clientId && ctx.clients.find((c) => c.id === p.clientId)?.name) || null,
            archived: !!p.archivedAt,
            openTasks: live.filter((t) => t.projectId === p.id && !t.done).length,
          })),
        clients: ctx.clients.map((c) => ({ id: c.id, name: c.name })),
        inboxOpenTasks: live.filter((t) => !t.projectId && !t.done).length,
      };
    }
    case "list_notes": {
      const q = str(args.query);
      const proj = findProject(ctx, args.project);
      const limit = typeof args.limit === "number" ? Math.max(1, Math.min(200, args.limit)) : 30;
      const list = ctx.notes
        .filter((n) => !n.archivedAt)
        .filter((n) => (proj === undefined ? true : proj === "inbox" ? !n.linkedProjectId : n.linkedProjectId === proj.id))
        .filter((n) => matches(q, n.title, n.body))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        total: list.length,
        notes: list.slice(0, limit).map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          project: (n.linkedProjectId && ctx.projects.find((p) => p.id === n.linkedProjectId)?.name) || null,
          createdAt: n.createdAt,
        })),
      };
    }
    case "search": {
      const q = str(args.query);
      if (!q) throw new Error("query обязателен");
      return {
        tasks: live.filter((t) => matches(q, t.title, t.description)).slice(0, 30).map((t) => taskOut(ctx, t, today)),
        notes: ctx.notes.filter((n) => !n.archivedAt && matches(q, n.title, n.body)).slice(0, 20).map((n) => ({ id: n.id, title: n.title })),
        projects: ctx.projects.filter((p) => matches(q, p.name)).map((p) => ({ id: p.id, name: p.name, archived: !!p.archivedAt })),
        clients: ctx.clients.filter((c) => matches(q, c.name)).map((c) => ({ id: c.id, name: c.name })),
      };
    }
    case "add_task": {
      const title = str(args.title);
      if (!title) throw new Error("title обязателен");
      const proj = findProject(ctx, args.project);
      const due = parseDue(args.due, today);
      const subtaskTitles = Array.isArray(args.subtasks) ? args.subtasks.filter((s): s is string => typeof s === "string" && !!s.trim()) : undefined;
      const id = ctx.addTask({
        title,
        done: false,
        projectId: proj && proj !== "inbox" ? proj.id : undefined,
        dueDate: due ?? undefined,
        priority: parsePriority(args.priority),
        description: str(args.description),
        subtaskTitles,
      });
      return { added: { id, title, project: proj && proj !== "inbox" ? proj.name : null, due: due ?? null } };
    }
    case "update_task": {
      const id = str(args.id);
      const task = ctx.tasks.find((t) => t.id === id);
      if (!task) throw new Error(`Задача ${id} не найдена`);
      const patch: Partial<Task> = {};
      const title = str(args.title);
      if (title) patch.title = title;
      if ("due" in args) {
        const due = parseDue(args.due, today);
        if (due === null) Object.assign(patch, { dueDate: undefined, startDate: undefined });
        else if (due) Object.assign(patch, { dueDate: due, startDate: undefined });
      }
      const prio = parsePriority(args.priority);
      if (prio !== undefined) patch.priority = prio;
      if (typeof args.description === "string") patch.description = args.description;
      if ("project" in args) {
        if (args.project === null) patch.projectId = undefined;
        else {
          const proj = findProject(ctx, args.project);
          patch.projectId = proj && proj !== "inbox" ? proj.id : undefined;
        }
      }
      if (Object.keys(patch).length === 0) throw new Error("Нечего менять: передайте title, due, priority, description или project");
      ctx.updateTask(task.id, patch);
      return { updated: taskOut(ctx, { ...task, ...patch } as Task, today) };
    }
    case "complete_task": {
      const id = str(args.id);
      const task = ctx.tasks.find((t) => t.id === id);
      if (!task) throw new Error(`Задача ${id} не найдена`);
      const want = args.done === false ? false : true;
      if (task.done !== want) ctx.toggleTask(task.id);
      return { id: task.id, title: task.title, done: want };
    }
    case "add_note": {
      const title = str(args.title);
      if (!title) throw new Error("title обязателен");
      const proj = findProject(ctx, args.project);
      const id = ctx.addNote({ title, body: typeof args.body === "string" ? args.body : "", pinned: false, linkedProjectId: proj && proj !== "inbox" ? proj.id : undefined });
      return { added: { id, title, project: proj && proj !== "inbox" ? proj.name : null } };
    }
    default:
      throw new Error(`Неизвестный инструмент ${name}`);
  }
}
