import { useMemo } from "react";
import { Box, RotateCcw } from "lucide-react";

import { useData } from "@/store/DataProvider";

import { dayLabel, plural } from "./model";
import { Screen } from "./Screen";

/** Finished boxes (right-click → «Завершить»). Each can come back with one click. */
export default function ArchiveScreen() {
  const { projects, clients, tasks, unarchiveProject } = useData();
  const list = useMemo(
    () => projects.filter((p) => p.archivedAt).sort((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? "")),
    [projects]
  );
  return (
    <Screen title="Архив" subtitle={list.length ? plural(list.length, "проект", "проекта", "проектов") : undefined}>
      <div className="space-y-1">
        {list.map((p) => {
          const client = p.clientId ? clients.find((c) => c.id === p.clientId) : undefined;
          const n = tasks.filter((t) => t.projectId === p.id).length;
          return (
            <div key={p.id} className="group flex items-center gap-3 rounded-xl px-4 py-3 hover:bg-white/[0.035]">
              <Box className="h-[18px] w-[18px] text-white/40" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] text-white/85">{p.name}</div>
                <div className="text-[12px] text-white/40">
                  {[client?.name, plural(n, "задача", "задачи", "задач"), p.archivedAt && `завершён ${dayLabel(p.archivedAt.slice(0, 10)).toLowerCase()}`]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => unarchiveProject(p.id)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] text-white/55 opacity-0 hover:bg-white/[0.06] hover:text-white/90 group-hover:opacity-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Вернуть
              </button>
            </div>
          );
        })}
        {list.length === 0 && (
          <p className="px-3 py-8 text-center text-[14px] text-white/40">Завершённых проектов нет. Правый клик по проекту слева → «Завершить».</p>
        )}
      </div>
    </Screen>
  );
}
