import { useRef, useState } from "react";
import { ArrowUp, Box, ChevronDown, Inbox, ListChecks, StickyNote } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { localDayStr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";

import { liveProjects, type BoxId } from "./model";

type Kind = "task" | "note";

/**
 * The one input at the bottom: write, pick «Задача / Заметка» and (where it isn't implied) the
 * box, Enter. A task written on «Сегодня» is due today; a note takes its first line as title.
 */
export function Composer({
  box,
  dueToday = false,
  placeholder,
  defaultKind = "task",
}: {
  box?: BoxId;
  dueToday?: boolean;
  placeholder?: string;
  defaultKind?: Kind;
}) {
  const { projects, addTask, addNote } = useData();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>(defaultKind);
  const [target, setTarget] = useState<BoxId>(box ?? "inbox");
  const ref = useRef<HTMLTextAreaElement>(null);
  const boxes = liveProjects(projects);
  const chosen = box ?? target;
  const chosenProject = chosen === "inbox" ? undefined : projects.find((p) => p.id === chosen);

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    const projectId = chosen === "inbox" ? undefined : chosen;
    if (kind === "task") {
      addTask({ title: value, done: false, projectId, dueDate: dueToday ? localDayStr() : undefined });
    } else {
      const [first, ...rest] = value.split("\n");
      addNote({ title: first.trim(), body: rest.join("\n").trim(), pinned: false, linkedProjectId: projectId });
    }
    setText("");
    ref.current?.focus();
  };

  return (
    <div className="rounded-2xl border border-white/[0.09] bg-[#18181b] px-4 pb-3 pt-3 focus-within:border-white/[0.16]">
      <textarea
        ref={ref}
        rows={1}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder ?? (kind === "task" ? "Новая задача…" : "Новая заметка: первая строка — заголовок")}
        className="block w-full resize-none bg-transparent text-[15px] leading-6 text-white/90 outline-none placeholder:text-white/35"
      />
      <div className="mt-2 flex items-center gap-1 text-[13px] text-white/55">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-white/[0.05] hover:text-white/85">
              {kind === "task" ? <ListChecks className="h-4 w-4" /> : <StickyNote className="h-4 w-4" />}
              {kind === "task" ? "Задача" : "Заметка"}
              <ChevronDown className="h-3.5 w-3.5 opacity-60" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => setKind("task")}>
              <ListChecks className="h-4 w-4" /> Задача
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setKind("note")}>
              <StickyNote className="h-4 w-4" /> Заметка
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {!box && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-md px-2 py-1 hover:bg-white/[0.05] hover:text-white/85">
                {chosenProject ? <Box className="h-4 w-4 shrink-0" /> : <Inbox className="h-4 w-4 shrink-0" />}
                <span className="truncate">{chosenProject?.name ?? "Входящие"}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
              <DropdownMenuItem onClick={() => setTarget("inbox")}>
                <Inbox className="h-4 w-4" /> Входящие
              </DropdownMenuItem>
              {boxes.length > 0 && <DropdownMenuSeparator />}
              {boxes.map((p) => (
                <DropdownMenuItem key={p.id} onClick={() => setTarget(p.id)}>
                  <Box className="h-4 w-4" /> {p.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <button
          type="button"
          onClick={submit}
          disabled={!text.trim()}
          aria-label="Добавить"
          className={cn(
            "ml-auto flex h-8 w-8 items-center justify-center rounded-full transition-colors",
            text.trim() ? "bg-brand text-brand-foreground hover:opacity-90" : "bg-white/[0.08] text-white/35"
          )}
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

