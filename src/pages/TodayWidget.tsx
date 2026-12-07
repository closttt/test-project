import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ArrowUpRight, Plus } from "lucide-react";

import { AnimatedCheckbox } from "@/components/ui/animated-checkbox";
import { PriorityPicker } from "@/components/PriorityPicker";
import { localDayStr } from "@/lib/format";
import { todayTasks } from "@/lib/todayTasks";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import type { Priority, Task } from "@/types";

/**
 * «Сегодня» — the small panel of the desktop app (route /widget, opened from the macOS widget,
 * the menu-bar icon or Таск менеджер → Окно). Today's tasks, priority on the right, everything
 * editable in place: write a task, retitle it, set its priority, tick it off. Same store as the
 * main window; desktop windows stay in step through DataProvider's `storage` listener.
 */

// The header drags the frameless desktop window; controls inside it must opt out.
const drag = { WebkitAppRegion: "drag" } as CSSProperties;
const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

export default function TodayWidget() {
  const { tasks, addTask, updateTask, toggleTask } = useData();

  // The day turns over while the panel sits open on the desktop.
  const [today, setToday] = useState(() => localDayStr());
  useEffect(() => {
    const id = setInterval(() => setToday(localDayStr()), 60_000);
    return () => clearInterval(id);
  }, []);

  const list = useMemo(() => todayTasks(tasks, today), [tasks, today]);
  const open = list.filter((t) => !t.done).length;

  const params = new URLSearchParams(window.location.search);
  const focusTask = params.get("task");
  const addRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusTask) addRef.current?.focus();
  }, [focusTask]);

  const [draft, setDraft] = useState("");
  const [draftPriority, setDraftPriority] = useState<Priority>(0);
  const submit = () => {
    const title = draft.trim();
    if (!title) return;
    addTask({ title, done: false, dueDate: today, priority: draftPriority });
    setDraft("");
    setDraftPriority(0);
  };

  const d = new Date();
  const dateLabel = `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <header style={drag} className="flex shrink-0 items-end justify-between gap-3 px-4 pb-3 pt-4">
        <div>
          <h1 className="text-lg font-semibold leading-tight">Сегодня</h1>
          <p className="text-xs text-muted-foreground">
            {dateLabel} · {list.length === 0 ? "задач нет" : `${list.length - open} из ${list.length} готово`}
          </p>
        </div>
        <a
          href="/"
          target="_blank"
          style={noDrag}
          title="Открыть Таск менеджер"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          Все задачи <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </header>

      <div className="mx-3 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          ref={addRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Новая задача на сегодня"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
        />
        <PriorityPicker p={draftPriority} onChange={setDraftPriority} emptyLabel="—" />
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
        {list.map((t) => (
          <Row
            key={t.id}
            task={t}
            today={today}
            autoFocus={t.id === focusTask}
            onToggle={() => toggleTask(t.id)}
            onRename={(title) => updateTask(t.id, { title })}
            onPriority={(priority) => updateTask(t.id, { priority })}
          />
        ))}
        {list.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-muted-foreground">
            На сегодня пусто. Впишите задачу выше.
          </li>
        )}
      </ul>
    </div>
  );
}

function Row({
  task,
  today,
  autoFocus,
  onToggle,
  onRename,
  onPriority,
}: {
  task: Task;
  today: string;
  autoFocus: boolean;
  onToggle: () => void;
  onRename: (title: string) => void;
  onPriority: (p: Priority) => void;
}) {
  const [title, setTitle] = useState(task.title);
  // Follow edits made in the other window — unless this field is being typed in right now.
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setTitle(task.title);
  }, [task.title]);

  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) {
      ref.current?.focus();
      ref.current?.scrollIntoView({ block: "nearest" });
    }
  }, [autoFocus]);

  const commit = () => {
    editing.current = false;
    const next = title.trim();
    if (next && next !== task.title) onRename(next);
    else setTitle(task.title);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
      editing.current = false;
      setTitle(task.title);
      setTimeout(() => ref.current?.blur());
    }
  };
  const overdue = !task.done && !!task.dueDate && task.dueDate < today;

  return (
    <li className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-muted/60">
      <AnimatedCheckbox checked={task.done} onChange={onToggle} priority={task.priority} label={task.title} size="sm" />
      <input
        ref={ref}
        value={title}
        onFocus={() => (editing.current = true)}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={onKey}
        className={cn(
          "min-w-0 flex-1 truncate bg-transparent text-sm outline-none",
          task.done && "text-muted-foreground line-through"
        )}
      />
      {overdue && <span className="shrink-0 text-[11px] text-risk">просрочено</span>}
      <PriorityPicker p={task.priority} onChange={onPriority} emptyLabel="—" />
    </li>
  );
}
