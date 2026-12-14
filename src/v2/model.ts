import { localDayStr, addDays } from "@/lib/format";
import { PRIORITY_RANK } from "@/lib/taskOrder";
import type { Client, Project, Task } from "@/types";

/**
 * v2 «Коробки» — the simplified CRM (route /v2). One idea, borrowed from Context Box:
 *  - a box = a project: everything about it (tasks, notes) in one scroll;
 *  - a group = a client: its boxes sit under its name in the sidebar;
 *  - «Входящие» = the box with no project: quick captures land there;
 *  - «Сегодня» = what stands on today across all boxes (the same list as the macOS widget).
 * Same store as the classic screens — nothing here owns data.
 */

/** "inbox" is the box of tasks and notes that belong to no project. */
export type BoxId = string | "inbox";

export const isLive = (t: Task) => !t.archivedAt;

export function boxTasks(tasks: Task[], box: BoxId): Task[] {
  // A meeting's task isn't «unsorted»: it lives on its day, not in «Входящие».
  return tasks.filter((t) => isLive(t) && (box === "inbox" ? !t.projectId && !t.meetingId : t.projectId === box));
}

export const byPriority = (a: Task, b: Task) =>
  (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3) || a.order - b.order;

/** Boxes worth showing: not archived, not finished. */
export function liveProjects(projects: Project[]): Project[] {
  return projects.filter((p) => !p.archivedAt && p.status !== "done" && p.status !== "archived");
}

export interface SidebarGroup {
  client: Client;
  boxes: Project[];
}

/** Clients with at least one live box, in name order; boxes without a client go separately. */
export function groupBoxes(clients: Client[], projects: Project[]): { groups: SidebarGroup[]; loose: Project[] } {
  const live = liveProjects(projects);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ru");
  const groups = clients
    .map((client) => ({ client, boxes: live.filter((p) => p.clientId === client.id).sort(byName) }))
    .filter((g) => g.boxes.length > 0)
    .sort((a, b) => byName(a.client, b.client));
  const known = new Set(clients.map((c) => c.id));
  const loose = live.filter((p) => !p.clientId || !known.has(p.clientId)).sort(byName);
  return { groups, loose };
}

const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];

export function longDate(d = new Date()): string {
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** «Сегодня» / «Завтра» / «Вчера» / «12 дек». */
export function dayLabel(date: string, today = localDayStr()): string {
  if (date === today) return "Сегодня";
  if (date === addDays(today, 1)) return "Завтра";
  if (date === addDays(today, -1)) return "Вчера";
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

/** «только что», «5 мин назад», «3 ч назад», «2 дн назад», «12 дек». */
export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "только что";
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} дн назад`;
  return dayLabel(localDayStr(new Date(iso)));
}

/** «3 задачи», «1 задача», «5 задач». */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} ${one}`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}
