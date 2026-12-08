import { useMemo, useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ArrowUpLeft, Box, ChevronDown, Folder, Inbox, Settings2, Sun } from "lucide-react";

import { ReminderEngine } from "@/components/ReminderEngine";
import { GamificationEngine } from "@/components/GamificationEngine";
import { MeetingSyncEngine } from "@/components/MeetingSyncEngine";
import { CalendarSyncEngine } from "@/components/CalendarSyncEngine";
import { localDayStr } from "@/lib/format";
import { todayTasks } from "@/lib/todayTasks";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";

import { boxTasks, groupBoxes } from "./model";

/**
 * Shell of the simplified CRM (/v2): a quiet sidebar — Сегодня, Входящие, then clients as groups
 * with their project boxes, loose boxes, and settings at the bottom — and one content panel.
 * Keeps the headless engines (reminders, XP, calendar / meeting sync) the classic layout runs.
 */
export function V2Layout() {
  const { tasks, clients, projects } = useData();
  const today = localDayStr();
  const todayOpen = useMemo(() => todayTasks(tasks, today).filter((t) => !t.done).length, [tasks, today]);
  const inboxOpen = useMemo(() => boxTasks(tasks, "inbox").filter((t) => !t.done).length, [tasks]);
  const { groups, loose } = useMemo(() => groupBoxes(clients, projects), [clients, projects]);
  const openIn = (id: string) => tasks.filter((t) => !t.archivedAt && !t.done && t.projectId === id).length;

  return (
    <div className="flex h-screen overflow-hidden bg-[#0d0e10] text-white">
      <aside className="flex w-64 shrink-0 flex-col px-3 pb-3 pt-5">
        <div className="px-3 pb-5 font-mono text-[13px] tracking-[0.18em] text-white/85">ТАСК МЕНЕДЖЕР</div>

        <nav className="space-y-0.5">
          <Item to="/v2" end icon={<Sun className="h-[18px] w-[18px]" />} label="Сегодня" count={todayOpen} />
          <Item to="/v2/inbox" icon={<Inbox className="h-[18px] w-[18px]" />} label="Входящие" count={inboxOpen} />
        </nav>

        <div className="mx-3 my-4 border-t border-dashed border-white/[0.08]" />

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          {groups.length > 0 && (
            <div>
              <Heading>Клиенты</Heading>
              <div className="space-y-0.5">
                {groups.map((g) => (
                  <Group key={g.client.id} name={g.client.name}>
                    {g.boxes.map((p) => (
                      <Item key={p.id} to={`/v2/box/${p.id}`} icon={<Box className="h-4 w-4" />} label={p.name} count={openIn(p.id)} nested />
                    ))}
                  </Group>
                ))}
              </div>
            </div>
          )}
          {loose.length > 0 && (
            <div>
              <Heading>Проекты</Heading>
              <div className="space-y-0.5">
                {loose.map((p) => (
                  <Item key={p.id} to={`/v2/box/${p.id}`} icon={<Box className="h-[18px] w-[18px]" />} label={p.name} count={openIn(p.id)} />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-0.5 pt-3">
          <Item to="/settings" icon={<Settings2 className="h-[18px] w-[18px]" />} label="Настройки" />
          <Item to="/" icon={<ArrowUpLeft className="h-[18px] w-[18px]" />} label="Прежний интерфейс" />
        </div>
      </aside>

      <main className="my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-[#141416]">
        <Outlet />
      </main>

      <ReminderEngine />
      <GamificationEngine />
      <MeetingSyncEngine />
      <CalendarSyncEngine />
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <div className="px-3 pb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">{children}</div>;
}

function Item({ to, icon, label, count, end, nested }: { to: string; icon: ReactNode; label: string; count?: number; end?: boolean; nested?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-[7px] text-[14px] transition-colors",
          nested && "pl-9",
          isActive ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.04] hover:text-white/90"
        )
      }
    >
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!!count && <span className="text-[12px] tabular-nums text-white/35">{count}</span>}
    </NavLink>
  );
}

/** A client: folds its boxes away. */
function Group({ name, children }: { name: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-[7px] text-[14px] text-white/65 hover:bg-white/[0.04] hover:text-white/90"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
        <Folder className="h-4 w-4 shrink-0 opacity-80" />
        <span className="truncate">{name}</span>
      </button>
      {open && <div className="space-y-0.5">{children}</div>}
    </div>
  );
}
