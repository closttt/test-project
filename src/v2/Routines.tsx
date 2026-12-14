import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, Repeat, Trash2 } from "lucide-react";

import { WEEKDAYS, daysLabel } from "@/lib/routines";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import { useToast } from "@/store/ToastProvider";
import type { Priority, Routine } from "@/types";

import { liveProjects } from "./model";

/**
 * «Повторяющиеся» on the week board (owner, 14.12.2026) — the routines of the classic «Повтор»
 * window, under the week: each puts its task on its weekdays (lib/routines.ts spawns them), so
 * they show up in the day columns. Click one to edit it in the form below, the bin stops it
 * (its open tasks from today on go too, history stays). The fold is remembered per device.
 */

const UI_KEY = "crm-v2-routines-ui";
const PRIO: { p: Priority; label: string; dot: string }[] = [
  { p: 1, label: "Высокий", dot: "bg-risk" },
  { p: 2, label: "Средний", dot: "bg-amber-400" },
  { p: 3, label: "Низкий", dot: "bg-brand" },
  { p: 0, label: "Без", dot: "bg-white/30" },
];
const dotOf = (p: Priority) => PRIO.find((x) => x.p === p)?.dot ?? "bg-white/30";

type Draft = { id?: string; title: string; days: number[]; priority: Priority; projectId?: string };
const EMPTY: Draft = { title: "", days: [], priority: 1 };

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(UI_KEY) === "collapsed";
  } catch {
    return false;
  }
}

export function Routines() {
  const { routines = [], projects, addRoutine, updateRoutine, deleteRoutine } = useData();
  const { toast } = useToast();
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const fold = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(UI_KEY, next ? "collapsed" : "open");
    } catch {
      /* per-device convenience */
    }
  };

  const boxes = useMemo(() => liveProjects(projects).sort((a, b) => a.name.localeCompare(b.name, "ru")), [projects]);
  const nameOf = (id?: string) => (id ? projects.find((p) => p.id === id)?.name : undefined);

  const [draft, setDraft] = useState<Draft>(EMPTY);
  const editing = !!draft.id;
  const ready = !!draft.title.trim() && draft.days.length > 0;
  const toggleDay = (d: number) =>
    setDraft((x) => ({ ...x, days: x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort((a, b) => a - b) }));

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const fields = { title: draft.title.trim(), days: draft.days, priority: draft.priority, projectId: draft.projectId };
    if (draft.id) {
      updateRoutine(draft.id, fields);
      toast("Повторяющаяся задача сохранена");
    } else {
      addRoutine(fields);
      toast(`«${fields.title}» · ${daysLabel(fields.days)} — задачи появятся на неделе`);
    }
    setDraft(EMPTY);
  };
  const edit = (r: Routine) => setDraft({ id: r.id, title: r.title, days: [...r.days], priority: r.priority, projectId: r.projectId });
  const remove = (r: Routine) => {
    deleteRoutine(r.id);
    if (draft.id === r.id) setDraft(EMPTY);
    toast(`«${r.title}» больше не повторяется`);
  };

  const pill = (on: boolean) =>
    cn("rounded-lg px-2.5 py-1 text-[13px] transition-colors", on ? "bg-white/[0.12] text-white" : "bg-white/[0.04] text-white/50 hover:text-white/85");

  return (
    <div className="rounded-2xl bg-white/[0.025] px-3 pb-3 pt-2">
      <div className="flex items-center gap-3 px-2 py-2">
        <button type="button" onClick={fold} className="flex items-center gap-2 text-left">
          <ChevronDown className={cn("h-4 w-4 text-white/40 transition-transform", collapsed && "-rotate-90")} />
          <Repeat className="h-4 w-4 text-white/55" />
          <span className="text-[15px] font-medium text-white/90">
            Повторяющиеся<span className="font-normal text-white/40"> · по дням недели</span>
          </span>
          {routines.length > 0 && <span className="text-[13px] tabular-nums text-white/40">{routines.length}</span>}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-1 space-y-3 border-t border-dashed border-white/[0.08] pt-3">
          {routines.length > 0 && (
            <div className="grid gap-2 px-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 15rem), 1fr))" }}>
              {routines.map((r) => (
                <div
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => edit(r)}
                  onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && edit(r)}
                  className={cn(
                    "group/routine flex cursor-pointer items-start gap-2 rounded-xl px-3 py-2.5 outline-none transition-colors",
                    draft.id === r.id ? "bg-white/[0.1] ring-1 ring-white/15" : "bg-white/[0.045] hover:bg-white/[0.07]"
                  )}
                >
                  <span className={cn("mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full", dotOf(r.priority))} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] text-white/90">{r.title}</div>
                    <div className="mt-0.5 truncate text-[12px] text-white/45">
                      {[daysLabel(r.days), nameOf(r.projectId)].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Удалить — перестанет повторяться"
                    aria-label={`Удалить «${r.title}»`}
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(r);
                    }}
                    className="rounded p-0.5 text-white/30 opacity-0 transition-opacity hover:text-risk focus:opacity-100 group-hover/routine:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={save} className="mx-2 space-y-2.5 rounded-xl bg-white/[0.03] p-3">
            <input
              value={draft.title}
              onChange={(e) => setDraft((x) => ({ ...x, title: e.target.value }))}
              placeholder={editing ? "Название" : "Новая повторяющаяся задача"}
              className="w-full bg-transparent text-[14px] text-white/90 outline-none placeholder:text-white/35"
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex gap-1">
                {WEEKDAYS.map((w) => (
                  <button key={w.d} type="button" aria-pressed={draft.days.includes(w.d)} onClick={() => toggleDay(w.d)} className={pill(draft.days.includes(w.d))}>
                    {w.short}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                {PRIO.map((o) => (
                  <button
                    key={o.p}
                    type="button"
                    aria-pressed={draft.priority === o.p}
                    onClick={() => setDraft((x) => ({ ...x, priority: o.p }))}
                    className={cn(pill(draft.priority === o.p), "inline-flex items-center gap-1.5")}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", o.dot)} />
                    {o.label}
                  </button>
                ))}
              </div>
              <select
                value={draft.projectId ?? ""}
                onChange={(e) => setDraft((x) => ({ ...x, projectId: e.target.value || undefined }))}
                aria-label="Проект"
                className="rounded-lg bg-white/[0.04] px-2 py-1 text-[13px] text-white/70 outline-none hover:text-white/90"
              >
                <option value="">Без проекта</option>
                {boxes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <div className="ml-auto flex gap-2">
                {editing && (
                  <button type="button" onClick={() => setDraft(EMPTY)} className="rounded-lg px-3 py-1 text-[13px] text-white/55 hover:text-white/90">
                    Отмена
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!ready}
                  className="rounded-lg bg-white/[0.12] px-3 py-1 text-[13px] text-white transition-colors hover:bg-white/[0.18] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {editing ? "Сохранить" : "Добавить"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
