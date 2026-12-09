import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Calendar, Check, ChevronRight, Folder, Inbox, Search } from "lucide-react";

import { addDays, localDayStr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import { useToast } from "@/store/ToastProvider";
import { PRIORITY_META, type Priority, type Task } from "@/types";

import { dayLabel, groupBoxes } from "./model";

/** Same order as the priority picker: Выс → Ср → Низ → без. */
const PRIORITIES: Priority[] = [1, 2, 3, 0];

const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

/** «пн, 14 дек» — the hint on the right of a date choice. */
function hint(date: string, today: string): string {
  const label = dayLabel(date, today);
  const wd = WEEKDAYS_SHORT[new Date(`${date}T12:00:00`).getDay()];
  return label === "Сегодня" || label === "Завтра" ? wd : `${wd}, ${label}`;
}

/** The next Monday strictly after today. */
function nextMonday(today: string): string {
  const wd = new Date(`${today}T12:00:00`).getDay();
  return addDays(today, ((8 - wd) % 7) || 7);
}

/**
 * Right-click on a task: put it into a project (or back to «Входящие»), give it a date or a
 * priority, add a subtask, delete. Moving and deleting can be undone from the toast.
 */
export function TaskMenu({
  x,
  y,
  task,
  onAddSubtask,
  onClose,
  initialView = "main",
}: {
  x: number;
  y: number;
  task: Task;
  /** Not on the week board: its cards have no subtask list to open. */
  onAddSubtask?: () => void;
  onClose: () => void;
  /** Open straight on a sub-list — the folder button on a task goes right to «Проект». */
  initialView?: "main" | "project" | "date" | "priority";
}) {
  const { projects, clients, updateTask, deleteTask, restoreTask } = useData();
  const { toast } = useToast();
  const today = localDayStr();
  const [view, setView] = useState<"main" | "project" | "date" | "priority">(initialView);
  const [query, setQuery] = useState("");

  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  // Keep the menu on screen once it has its real size (it changes with the view and the filter).
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
    setPos((p) => (p.left === left && p.top === top ? p : { left, top }));
  });

  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;
  const { groups, loose } = useMemo(() => groupBoxes(clients, projects), [clients, projects]);

  const item = "flex w-full items-center rounded-md px-3 py-1.5 text-left text-[13px] hover:bg-white/[0.07]";
  const sep = <div className="mx-2 my-1 border-t border-white/[0.06]" />;
  const tick = (on: boolean) => <Check className={cn("ml-auto h-3.5 w-3.5 shrink-0 text-white/70", !on && "invisible")} />;

  const moveTo = (projectId: string | undefined, name: string) => {
    onClose();
    if (projectId === task.projectId) return;
    const before = { projectId: task.projectId, section: task.section };
    updateTask(task.id, { projectId, section: undefined });
    toast(projectId ? `Задача перенесена в «${name}»` : "Задача перенесена во «Входящие»", {
      actionLabel: "Вернуть",
      onAction: () => updateTask(task.id, before),
    });
  };

  const setDate = (dueDate: string | undefined) => {
    onClose();
    updateTask(task.id, dueDate ? { dueDate } : { dueDate: undefined, startDate: undefined });
  };

  let body: ReactNode;
  if (view === "project") {
    const q = query.trim().toLowerCase();
    const hit = (s: string) => !q || s.toLowerCase().includes(q);
    const shown = groups
      .map((g) => ({ ...g, boxes: hit(g.client.name) ? g.boxes : g.boxes.filter((b) => hit(b.name)) }))
      .filter((g) => g.boxes.length > 0);
    const looseShown = loose.filter((b) => hit(b.name));
    const first = shown[0]?.boxes[0] ?? looseShown[0];
    const box = (p: { id: string; name: string }) => (
      <button key={p.id} type="button" className={item} onClick={() => moveTo(p.id, p.name)}>
        <Folder className="mr-2 h-3.5 w-3.5 shrink-0 opacity-60" />
        <span className="truncate">{p.name}</span>
        {tick(p.id === task.projectId)}
      </button>
    );
    body = (
      <>
        <div className="flex items-center gap-2 px-3 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-white/35" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && q && first) moveTo(first.id, first.name);
            }}
            placeholder="Проект или клиент"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white/90 outline-none placeholder:text-white/35"
          />
        </div>
        {sep}
        <div className="max-h-72 overflow-y-auto">
          {hit("Входящие") && (
            <button type="button" className={item} onClick={() => moveTo(undefined, "Входящие")}>
              <Inbox className="mr-2 h-3.5 w-3.5 shrink-0 opacity-60" />
              <span className="truncate">Входящие — без проекта</span>
              {tick(!task.projectId)}
            </button>
          )}
          {shown.map((g) => (
            <div key={g.client.id}>
              <div className="px-3 pb-0.5 pt-2 text-[11px] uppercase tracking-[0.12em] text-white/35">{g.client.name}</div>
              {g.boxes.map(box)}
            </div>
          ))}
          {looseShown.length > 0 && (
            <div>
              {shown.length > 0 && <div className="px-3 pb-0.5 pt-2 text-[11px] uppercase tracking-[0.12em] text-white/35">Без клиента</div>}
              {looseShown.map(box)}
            </div>
          )}
          {q && shown.length === 0 && looseShown.length === 0 && !hit("Входящие") && (
            <div className="px-3 py-2 text-[12px] text-white/40">Ничего не нашлось</div>
          )}
        </div>
      </>
    );
  } else if (view === "priority") {
    body = PRIORITIES.map((p) => (
      <button
        key={p}
        type="button"
        className={item}
        onClick={() => {
          onClose();
          if (p !== task.priority) updateTask(task.id, { priority: p });
        }}
      >
        <span className="mr-2.5 h-2 w-2 shrink-0 rounded-full" style={{ background: PRIORITY_META[p].dot }} />
        <span>{PRIORITY_META[p].label}</span>
        {tick(p === task.priority)}
      </button>
    ));
  } else if (view === "date") {
    const choices: [string, string][] = [
      ["Сегодня", today],
      ["Завтра", addDays(today, 1)],
      ["В понедельник", nextMonday(today)],
      ["Через неделю", addDays(today, 7)],
    ];
    body = (
      <>
        {choices.map(([label, date]) => (
          <button key={label} type="button" className={item} onClick={() => setDate(date)}>
            <span>{label}</span>
            <span className="ml-auto pl-3 text-[12px] text-white/35">{hint(date, today)}</span>
            {task.dueDate === date && <Check className="ml-2 h-3.5 w-3.5 shrink-0 text-white/70" />}
          </button>
        ))}
        {sep}
        <label className={cn(item, "cursor-pointer gap-2")}>
          <Calendar className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <input
            type="date"
            defaultValue={task.dueDate ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              // Typing the year fires partial values like 0002-…; take only a real date.
              if (/^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 2000) setDate(v);
            }}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white/85 outline-none [color-scheme:dark]"
          />
        </label>
        {task.dueDate && (
          <>
            {sep}
            <button type="button" className={item} onClick={() => setDate(undefined)}>
              Без даты
            </button>
          </>
        )}
      </>
    );
  } else {
    body = (
      <>
        <button type="button" className={item} onClick={() => setView("project")}>
          <span>Проект</span>
          <span className="ml-auto max-w-[8rem] truncate pl-3 text-[12px] text-white/35">{project?.name ?? "Входящие"}</span>
          <ChevronRight className="ml-1 h-3.5 w-3.5 shrink-0 text-white/35" />
        </button>
        <button type="button" className={item} onClick={() => setView("date")}>
          <span>Дата</span>
          <span className="ml-auto pl-3 text-[12px] text-white/35">{task.dueDate ? dayLabel(task.dueDate, today) : "нет"}</span>
          <ChevronRight className="ml-1 h-3.5 w-3.5 shrink-0 text-white/35" />
        </button>
        <button type="button" className={item} onClick={() => setView("priority")}>
          <span>Приоритет</span>
          <span className="ml-auto flex items-center gap-1.5 pl-3 text-[12px] text-white/35">
            <span className="h-2 w-2 rounded-full" style={{ background: PRIORITY_META[task.priority].dot }} />
            {PRIORITY_META[task.priority].label}
          </span>
          <ChevronRight className="ml-1 h-3.5 w-3.5 shrink-0 text-white/35" />
        </button>
        {onAddSubtask && (
          <>
            {sep}
            <button
              type="button"
              className={item}
              onClick={() => {
                onClose();
                onAddSubtask();
              }}
            >
              Добавить подзадачу
            </button>
          </>
        )}
        {sep}
        <button
          type="button"
          className={`${item} text-risk hover:bg-risk/10`}
          onClick={() => {
            onClose();
            deleteTask(task.id);
            toast("Задача удалена", { actionLabel: "Вернуть", onAction: () => restoreTask(task) });
          }}
        >
          Удалить
        </button>
      </>
    );
  }

  return (
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={pos}
      className="fixed z-50 w-64 rounded-xl border border-white/[0.08] bg-[#1c1c1f] p-1 text-white/85 shadow-xl"
    >
      {body}
    </div>
  );
}
