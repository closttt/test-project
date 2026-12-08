import { useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AlertCircle, CheckCheck, ChevronLeft, ChevronRight, Plus, Sun } from "lucide-react";

import { AnimatedCheckbox } from "@/components/ui/animated-checkbox";
import { localDayStr } from "@/lib/format";
import { isSnoozed } from "@/lib/taskGrouping";
import { todayTasks } from "@/lib/todayTasks";
import { BACKLOG_KEY, onDay, weekDays, weekRangeLabel, type WeekDay } from "@/lib/weekBoard";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import type { Task } from "@/types";

import { Composer } from "./Composer";
import { byPriority, plural } from "./model";
import { Progress, Section } from "./Section";
import { Screen } from "./Screen";
import { TaskItem } from "./TaskItem";

type Mode = "today" | "week";
const MODE_KEY = "crm-v2-tasks-mode";

/**
 * «Задачи»: two ways to look at the same tasks, switched at the top —
 *  - Сегодня: what stands on today (overdue, the day, done folded);
 *  - Неделя: the week board — a backlog of undated tasks plus a column per day; plan the week by
 *    dragging cards between them (onto a day = due that day, onto the backlog = no date).
 */
export default function TasksScreen() {
  const [mode, setModeState] = useState<Mode>(() => (readMode() === "week" ? "week" : "today"));
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* per-device convenience only */
    }
  };
  const [offset, setOffset] = useState(0);
  const { settings } = useData();
  const days = useMemo(() => weekDays(offset, settings.weekStartsMonday), [offset, settings.weekStartsMonday]);

  const toggle = (
    <div className="flex items-center gap-3">
      {mode === "week" && (
        <div className="flex items-center gap-1 text-[13px] text-white/55">
          <button type="button" onClick={() => setOffset((o) => o - 1)} aria-label="Прошлая неделя" className="rounded p-1 hover:bg-white/[0.06] hover:text-white/90">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setOffset(0)} className="min-w-[6.5rem] rounded px-2 py-1 text-center hover:bg-white/[0.06] hover:text-white/90">
            {offset === 0 ? "Эта неделя" : weekRangeLabel(days)}
          </button>
          <button type="button" onClick={() => setOffset((o) => o + 1)} aria-label="Следующая неделя" className="rounded p-1 hover:bg-white/[0.06] hover:text-white/90">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="flex rounded-xl bg-white/[0.05] p-1 text-[13px]">
        {(["today", "week"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cn("rounded-lg px-3 py-1", mode === m ? "bg-white/[0.1] text-white" : "text-white/55 hover:text-white/85")}
          >
            {m === "today" ? "Сегодня" : "Неделя"}
          </button>
        ))}
      </div>
    </div>
  );

  if (mode === "today") {
    return (
      <Screen title="Задачи" right={toggle} composer={<Composer dueToday placeholder="Что сделать сегодня?" />}>
        <TodayList />
      </Screen>
    );
  }
  return (
    <Screen title="Задачи" subtitle={offset === 0 ? weekRangeLabel(days) : undefined} right={toggle} wide>
      <WeekBoard days={days} />
    </Screen>
  );
}

function readMode(): string | null {
  try {
    return localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
}

function TodayList() {
  const { tasks } = useData();
  const today = localDayStr();
  const list = useMemo(() => todayTasks(tasks, today), [tasks, today]);
  const overdue = list.filter((t) => !t.done && !!t.dueDate && t.dueDate < today);
  const current = list.filter((t) => !t.done && !overdue.includes(t));
  const closed = list.filter((t) => t.done);
  return (
    <>
      {overdue.length > 0 && (
        <Section icon={<AlertCircle className="h-[18px] w-[18px] text-risk" />} title="Просрочено" extra={plural(overdue.length, "задача", "задачи", "задач")}>
          {overdue.map((t) => (
            <TaskItem key={t.id} task={t} showBox />
          ))}
        </Section>
      )}
      <Section icon={<Sun className="h-[18px] w-[18px]" />} title="На сегодня" extra={list.length ? <Progress done={closed.length} total={list.length} /> : undefined}>
        {current.length === 0 ? (
          <p className="px-3 py-6 text-center text-[14px] text-white/40">{list.length ? "Всё на сегодня закрыто." : "На сегодня пусто."}</p>
        ) : (
          current.map((t) => <TaskItem key={t.id} task={t} showBox showDate={false} />)
        )}
      </Section>
      {closed.length > 0 && (
        <Section icon={<CheckCheck className="h-[18px] w-[18px]" />} title="Сделано сегодня" extra={closed.length} defaultOpen={false}>
          {closed.map((t) => (
            <TaskItem key={t.id} task={t} showBox showDate={false} />
          ))}
        </Section>
      )}
    </>
  );
}

// ── Неделя ──

function WeekBoard({ days }: { days: WeekDay[] }) {
  const { tasks, updateTask } = useData();
  const today = localDayStr();
  const live = useMemo(() => tasks.filter((t) => !t.archivedAt && !isSnoozed(t)), [tasks]);
  const backlog = useMemo(() => live.filter((t) => !t.done && !t.dueDate).sort(byPriority), [live]);
  const byDay = useMemo(
    () =>
      Object.fromEntries(
        days.map((d) => {
          // Open tasks: their day (overdue ones collect in today's column, so nothing gets lost).
          // Closed tasks: only on the day they were due — never swept into today with the overdue.
          const on = live.filter((t) => (t.done ? t.dueDate === d.date : onDay(t, d.date, days, today)));
          return [d.date, [...on.filter((t) => !t.done).sort(byPriority), ...on.filter((t) => t.done)]];
        })
      ) as Record<string, Task[]>,
    [live, days, today]
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [dragging, setDragging] = useState<Task | null>(null);
  const onStart = (e: DragStartEvent) => setDragging((e.active.data.current?.task as Task) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const task = e.active.data.current?.task as Task | undefined;
    const target = e.over?.id as string | undefined;
    if (!task || !target) return;
    if (target === BACKLOG_KEY) {
      if (task.dueDate) updateTask(task.id, { dueDate: undefined, startDate: undefined });
    } else if (task.dueDate !== target || task.startDate) {
      updateTask(task.id, { dueDate: target, startDate: undefined });
    }
  };

  // Пн–Пт are the week; Сб/Вс sit to the side (whatever day the week starts on).
  const isWeekend = (date: string) => {
    const [y, m, dd] = date.split("-").map(Number);
    const wd = new Date(y, m - 1, dd).getDay();
    return wd === 0 || wd === 6;
  };
  const workdays = days.filter((d) => !isWeekend(d.date));
  const weekend = days.filter((d) => isWeekend(d.date)).sort((a, b) => (a.label === "Суббота" ? -1 : b.label === "Суббота" ? 1 : 0));
  const dayColumn = (d: WeekDay, compact = false) => (
    <Column key={d.date} id={d.date} title={d.label} sub={d.short} today={d.isToday} past={d.date < today} compact={compact}>
      {(byDay[d.date] ?? []).map((t) => (
        <Card key={`${t.id}@${d.date}`} task={t} dragId={`${t.id}@${d.date}`} />
      ))}
    </Column>
  );

  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex h-full min-h-[24rem] gap-2 overflow-x-auto pb-2">
        <Column id={BACKLOG_KEY} title="Бэклог" sub={backlog.length ? plural(backlog.length, "задача", "задачи", "задач") : "без даты"} wide>
          {backlog.map((t) => (
            <Card key={t.id} task={t} dragId={t.id} />
          ))}
        </Column>
        {workdays.map((d) => dayColumn(d))}
        {/* Saturday and Sunday are extra: one narrow column, each day its own drop zone. */}
        <div className="flex w-40 shrink-0 flex-col gap-2">{weekend.map((d) => dayColumn(d, true))}</div>
      </div>
      <DragOverlay dropAnimation={null}>{dragging && <CardBody task={dragging} lifted />}</DragOverlay>
    </DndContext>
  );
}

function Column({
  id,
  title,
  sub,
  today,
  past,
  wide,
  compact,
  children,
}: {
  id: string;
  title: string;
  sub: string;
  today?: boolean;
  past?: boolean;
  wide?: boolean;
  /** Weekend half-column: shares the height with the other weekend day. */
  compact?: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const { addTask } = useData();
  const [draft, setDraft] = useState("");
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    addTask({ title, done: false, dueDate: id === BACKLOG_KEY ? undefined : id });
    setDraft("");
  };
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-w-0 shrink-0 flex-col rounded-2xl px-1.5 pb-2 pt-3 transition-colors",
        // The week fits the window: the backlog keeps its width, the days share the rest.
        wide ? "w-52" : compact ? "min-h-0 flex-1" : "min-w-[8rem] flex-1",
        isOver ? "bg-white/[0.07]" : "bg-white/[0.025]",
        past && "opacity-60"
      )}
    >
      <div className="px-2 pb-3">
        <div className={cn("text-[14px] font-medium", today ? "text-white" : "text-white/80")}>
          {title}
          {today && <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-brand align-middle" />}
        </div>
        <div className="text-[12px] text-white/40">{sub}</div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden">{children}</div>
      <div className="mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-white/35 focus-within:bg-white/[0.05]">
        <Plus className="h-3.5 w-3.5 shrink-0" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Задача"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-white/85 outline-none placeholder:text-white/35"
        />
      </div>
    </div>
  );
}

function Card({ task, dragId }: { task: Task; dragId: string }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: dragId, data: { task } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("touch-none", isDragging && "opacity-30")}>
      <CardBody task={task} />
    </div>
  );
}

const PRIORITY_DOT: Record<number, string> = { 1: "bg-risk", 2: "bg-amber-400", 3: "bg-brand" };

function CardBody({ task, lifted }: { task: Task; lifted?: boolean }) {
  const { projects, toggleTask } = useData();
  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;
  return (
    <div
      className={cn(
        "flex min-h-[4.25rem] cursor-grab items-start gap-2 rounded-xl px-2.5 py-3 active:cursor-grabbing",
        lifted ? "w-[10rem] bg-[#26262a]" : "bg-white/[0.045] hover:bg-white/[0.07]"
      )}
    >
      <div className="pt-[2px]" onPointerDown={(e) => e.stopPropagation()}>
        <AnimatedCheckbox checked={task.done} onChange={() => toggleTask(task.id)} size="sm" label={task.title} />
      </div>
      <div className="min-w-0 flex-1">
        <div className={cn("text-[13px] leading-[1.4] [overflow-wrap:anywhere]", task.done ? "text-white/40 line-through" : "text-white/85")}>{task.title}</div>
        {(project || task.priority > 0) && (
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-white/40">
            {task.priority > 0 && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PRIORITY_DOT[task.priority])} />}
            {project && <span className="truncate">{project.name}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
