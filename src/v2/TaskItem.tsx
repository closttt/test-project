import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Folder, MoreHorizontal, Plus, Sun, Video } from "lucide-react";
import { Link } from "react-router-dom";

import { AnimatedCheckbox } from "@/components/ui/animated-checkbox";
import { PriorityPicker } from "@/components/PriorityPicker";
import { localDayStr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import type { Task } from "@/types";

import { dayLabel } from "./model";
import { TaskMenu } from "./TaskMenu";

/**
 * One task: checkbox, title (click to rename), muted description, and on the right only what
 * matters — subtasks count, date when it's not obvious, the box it lives in (on «Сегодня»),
 * priority. The folder button opens the project list; «…» and the right-click open the full menu
 * (project, date, priority, subtask, delete). Subtasks unfold under the title.
 */
export function TaskItem({
  task,
  showBox = false,
  showDate = true,
  pullToday = false,
}: {
  task: Task;
  showBox?: boolean;
  showDate?: boolean;
  /** Backlog on «Сегодня»: a sun button on hover puts the task on today. */
  pullToday?: boolean;
}) {
  const { projects, toggleTask, updateTask, toggleSubtask, addSubtask } = useData();
  const today = localDayStr();
  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  useEffect(() => {
    if (!editing) setTitle(task.title);
  }, [task.title, editing]);
  const commit = () => {
    setEditing(false);
    const next = title.trim();
    if (next && next !== task.title) updateTask(task.id, { title: next });
    else setTitle(task.title);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") {
      setTitle(task.title);
      setEditing(false);
    }
  };

  const subs = task.subtasks ?? [];
  const subsDone = subs.filter((s) => s.done).length;
  const [open, setOpen] = useState(false);
  const [subDraft, setSubDraft] = useState("");
  const subRef = useRef<HTMLInputElement>(null);
  const addSub = () => {
    const t = subDraft.trim();
    if (!t) return;
    addSubtask(task.id, t);
    setSubDraft("");
  };

  const [menu, setMenu] = useState<{ x: number; y: number; view?: "project" } | null>(null);
  /** Open the menu under a button (folder / «…»), right-aligned to it. */
  const menuAt = (el: HTMLElement, view?: "project") => {
    const r = el.getBoundingClientRect();
    setMenu({ x: r.right - 240, y: r.bottom + 4, view });
  };
  const openSubtask = () => {
    setOpen(true);
    setTimeout(() => subRef.current?.focus());
  };

  const overdue = !task.done && !!task.dueDate && task.dueDate < today;
  const dateText = task.dueDate && showDate ? dayLabel(task.dueDate, today) : null;

  return (
    <div className="group/task">
      <div
        className={cn("flex items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-white/[0.03]", menu && "bg-white/[0.04]")}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest("input, textarea")) return;
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <div className="pt-[3px]">
          <AnimatedCheckbox checked={task.done} onChange={() => toggleTask(task.id)} priority={task.priority} label={task.title} />
        </div>

        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commit}
              onKeyDown={onKey}
              className="w-full bg-transparent text-[15px] leading-6 text-white/90 outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={cn(
                "block w-full text-left text-[15px] leading-6",
                task.done ? "text-white/40 line-through decoration-white/30" : "text-white/90"
              )}
            >
              {task.title}
            </button>
          )}
          {task.meetingId ? (
            // A meeting's task: time · length, and the call link when there is one.
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-5 text-white/45">
              <Video className="h-3.5 w-3.5 shrink-0" />
              {task.links[0] ? (
                <a href={task.links[0]} target="_blank" rel="noreferrer" className="hover:text-white/80 hover:underline">
                  {task.description}
                </a>
              ) : (
                task.description
              )}
            </p>
          ) : (
            task.description &&
            !task.done && <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-white/45">{task.description}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 pt-[2px] text-[12px] text-white/45">
          {subs.length > 0 && (
            <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 rounded px-1 hover:text-white/80">
              {subsDone}/{subs.length}
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
            </button>
          )}
          {showBox && project && (
            <Link to={`/v2/box/${project.id}`} className="max-w-[10rem] truncate hover:text-white/80">
              {project.name}
            </Link>
          )}
          {dateText && <span className={cn(overdue && "text-risk")}>{dateText}</span>}
          <PriorityPicker p={task.priority} onChange={(priority) => updateTask(task.id, { priority })} emptyLabel="—" />
          {pullToday && !task.done && (
            <button
              type="button"
              aria-label="На сегодня"
              title="На сегодня"
              onClick={() => updateTask(task.id, { dueDate: today, startDate: undefined })}
              className="rounded p-0.5 text-white/30 opacity-0 transition-opacity hover:text-white/80 focus:opacity-100 group-hover/task:opacity-100"
            >
              <Sun className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Проект"
            title="Проект"
            onClick={(e) => menuAt(e.currentTarget, "project")}
            className={cn(
              "rounded p-0.5 text-white/30 opacity-0 transition-opacity hover:text-white/80 focus:opacity-100 group-hover/task:opacity-100",
              menu?.view && "opacity-100"
            )}
          >
            <Folder className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Ещё"
            onClick={(e) => menuAt(e.currentTarget)}
            className={cn(
              "rounded p-0.5 text-white/30 opacity-0 transition-opacity hover:text-white/80 focus:opacity-100 group-hover/task:opacity-100",
              menu && !menu.view && "opacity-100"
            )}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>

      {menu && <TaskMenu x={menu.x} y={menu.y} task={task} initialView={menu.view} onAddSubtask={openSubtask} onClose={() => setMenu(null)} />}

      {open && (
        <div className="mb-1 ml-[1.15rem] border-l border-white/[0.07] pl-5">
          {subs.map((s) => (
            <div key={s.id} className="flex items-center gap-3 py-1.5">
              <AnimatedCheckbox checked={s.done} onChange={() => toggleSubtask(task.id, s.id)} size="sm" label={s.title} />
              <span className={cn("text-[14px]", s.done ? "text-white/40 line-through" : "text-white/80")}>{s.title}</span>
            </div>
          ))}
          <div className="flex items-center gap-3 py-1.5 text-white/40">
            <Plus className="h-4 w-4" />
            <input
              ref={subRef}
              value={subDraft}
              onChange={(e) => setSubDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addSub()}
              placeholder="Подзадача"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-white/80 outline-none placeholder:text-white/35"
            />
          </div>
        </div>
      )}
    </div>
  );
}
