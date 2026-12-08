import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from "react-router-dom";
import {
  Archive,
  ArrowUpLeft,
  BookOpen,
  Box,
  CalendarRange,
  ChevronDown,
  Folder,
  GraduationCap,
  Inbox,
  Plus,
  Search,
  Settings2,
  StickyNote,
  Sun,
} from "lucide-react";

import { QuickAddDialog } from "@/components/QuickAddDialog";
import { ReminderEngine } from "@/components/ReminderEngine";
import { MeetingSyncEngine } from "@/components/MeetingSyncEngine";
import { CalendarSyncEngine } from "@/components/CalendarSyncEngine";
import { localDayStr } from "@/lib/format";
import { todayTasks } from "@/lib/todayTasks";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import { useUI } from "@/store/UIProvider";
import { ACCENTS } from "@/types";

import { ACCENT, accentVars } from "./accent";
import { boxTasks, groupBoxes } from "./model";

/**
 * Shell of the simplified CRM (/v2). Sidebar, top to bottom:
 *  - Сегодня (the whole app is «focus» now: today's tasks and meetings, nothing else),
 *    Задачи (today / week board), Входящие, Заметки, База знаний, Ученики;
 *  - КЛИЕНТЫ as groups holding their project boxes, ПРОЕКТЫ without a client — «+» creates,
 *    right-click a box → «Завершить» sends it to the archive;
 *  - Архив, Настройки, the classic interface.
 * Runs the headless engines the classic layout runs (reminders, calendar / meeting sync) —
 * but not the XP one: gamification is gone here.
 */
export function V2Layout() {
  const { tasks, clients, projects, addClient, addProject, settings } = useData();

  const BRAND = useMemo(() => accentVars(ACCENT), []);

  // Portals (menus, quick add) live outside this tree, so the accent goes on <html> too.
  // DataProvider writes the classic accent there on mount and on settings changes — re-apply
  // after it, and hand the classic accent back when leaving /v2.
  useEffect(() => {
    const root = document.documentElement;
    const id = setTimeout(() => Object.entries(BRAND).forEach(([k, v]) => root.style.setProperty(k, String(v))));
    return () => {
      clearTimeout(id);
      root.style.setProperty("--brand", ACCENTS[settings.accent].hsl);
      root.style.setProperty("--ring", ACCENTS[settings.accent].hsl);
      ["--brand-foreground", "--success", "--success-foreground", "--craft-accent", "--craft-accent-hover", "--craft-accent-fg", "--craft-tile"].forEach((k) =>
        root.style.removeProperty(k)
      );
    };
  }, [settings.accent, BRAND]);
  const today = localDayStr();
  const todayOpen = useMemo(() => todayTasks(tasks, today).filter((t) => !t.done).length, [tasks, today]);
  const inboxOpen = useMemo(() => boxTasks(tasks, "inbox").filter((t) => !t.done).length, [tasks]);
  const all = useMemo(() => groupBoxes(clients, projects), [clients, projects]);

  // Общий поиск по клиентам и проектам: a client stays when its name or one of its boxes
  // matches (a name match keeps all its boxes); finished boxes that match are listed too.
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const q = query.trim().toLowerCase();
  const has = (s: string) => s.toLowerCase().includes(q);
  const { groups, loose } = useMemo(() => {
    if (!q) return all;
    return {
      groups: all.groups
        .map((g) => (has(g.client.name) ? g : { ...g, boxes: g.boxes.filter((b) => has(b.name)) }))
        .filter((g) => g.boxes.length > 0),
      loose: all.loose.filter((b) => has(b.name)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q]);
  const archivedHits = useMemo(() => (q ? projects.filter((p) => p.archivedAt && has(p.name)) : []), [projects, q]);
  const openIn = (id: string) => tasks.filter((t) => !t.archivedAt && !t.done && t.projectId === id).length;
  const navigate = useNavigate();
  const { setQuickAddOpen } = useUI();
  const boxMatch = useMatch("/v2/box/:id");

  // ?add=1 (the desktop app's «+» in the macOS widget) opens quick add once, then leaves the URL.
  const location = useLocation();
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    if (sp.get("add") !== "1") return;
    setQuickAddOpen(true);
    sp.delete("add");
    navigate({ pathname: location.pathname, search: sp.toString() ? `?${sp}` : "" }, { replace: true });
  }, [location.search, location.pathname, navigate, setQuickAddOpen]);

  // «N» anywhere (outside a text field) opens quick add — same key as the classic app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "л")) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "n" || e.key === "т")) {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setQuickAddOpen]);

  // Clients that have no live boxes yet still show up as empty groups once just created.
  const [freshClients, setFreshClients] = useState<string[]>([]);
  const emptyGroups = clients.filter((c) => freshClients.includes(c.id) && !groups.some((g) => g.client.id === c.id));

  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [creating, setCreating] = useState<null | { kind: "client" } | { kind: "project"; clientId?: string }>(null);

  const createProject = (name: string, clientId?: string) => {
    const id = addProject({ name, clientId, status: "active" });
    navigate(`/v2/box/${id}`);
  };
  // addClient returns nothing — the new client is picked up on the next render (effect below),
  // so its empty group can show right away and take the first project.
  const pendingClient = useRef<{ before: Set<string>; name: string } | null>(null);
  const createClient = (name: string) => {
    pendingClient.current = { before: new Set(clients.map((c) => c.id)), name };
    addClient({ name, status: "active", revenue: 0, expectedPayment: 0, payments: [], lastActivityAt: new Date().toISOString() });
  };
  useEffect(() => {
    const p = pendingClient.current;
    if (!p) return;
    const added = clients.find((c) => !p.before.has(c.id) && c.name === p.name);
    if (added) {
      setFreshClients((f) => [...f, added.id]);
      pendingClient.current = null;
    }
  }, [clients]);

  const boxItem = (p: { id: string; name: string }, nested = false) => (
    <Item
      key={p.id}
      to={`/v2/box/${p.id}`}
      icon={<Box className={nested ? "h-4 w-4" : "h-[18px] w-[18px]"} />}
      label={p.name}
      count={openIn(p.id)}
      nested={nested}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY, id: p.id });
      }}
    />
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#0d0e10] text-white" style={BRAND}>
      <aside className="flex w-64 shrink-0 flex-col px-3 pb-3 pt-5">
        <div className="px-3 pb-5 font-mono text-[13px] tracking-[0.18em] text-white/85">ТАСК МЕНЕДЖЕР</div>

        <nav className="space-y-0.5">
          <Item to="/v2" end icon={<Sun className="h-[18px] w-[18px]" />} label="Сегодня" count={todayOpen} />
          <Item to="/v2/tasks" icon={<CalendarRange className="h-[18px] w-[18px]" />} label="Задачи" />
          <Item to="/v2/inbox" icon={<Inbox className="h-[18px] w-[18px]" />} label="Входящие" count={inboxOpen} />
          <Item to="/v2/notes" icon={<StickyNote className="h-[18px] w-[18px]" />} label="Заметки" />
          <Item to="/v2/knowledge" icon={<BookOpen className="h-[18px] w-[18px]" />} label="База знаний" />
          <Item to="/v2/students" icon={<GraduationCap className="h-[18px] w-[18px]" />} label="Ученики" />
        </nav>

        <div className="mx-3 my-4 border-t border-dashed border-white/[0.08]" />

        <label className="mb-4 flex items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-[7px] text-white/40 focus-within:bg-white/[0.08] focus-within:text-white/75">
          <Search className="h-4 w-4 shrink-0" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
                e.currentTarget.blur();
              }
            }}
            placeholder="Клиенты и проекты"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-white/90 outline-none placeholder:text-white/35"
          />
          {!query && <kbd className="text-[11px] text-white/30">⌘K</kbd>}
        </label>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
          <div>
            <Heading onAdd={() => setCreating({ kind: "client" })} addLabel="Новый клиент">
              Клиенты
            </Heading>
            {creating?.kind === "client" && (
              <InlineCreate placeholder="Имя клиента" onDone={(name) => (name && createClient(name), setCreating(null))} />
            )}
            <div className="space-y-0.5">
              {groups.map((g) => (
                <Group key={g.client.id} name={g.client.name} onAdd={() => setCreating({ kind: "project", clientId: g.client.id })}>
                  {creating?.kind === "project" && creating.clientId === g.client.id && (
                    <InlineCreate nested placeholder="Название проекта" onDone={(name) => (name && createProject(name, g.client.id), setCreating(null))} />
                  )}
                  {g.boxes.map((p) => boxItem(p, true))}
                </Group>
              ))}
              {!q && emptyGroups.map((c) => (
                <Group key={c.id} name={c.name} onAdd={() => setCreating({ kind: "project", clientId: c.id })}>
                  {creating?.kind === "project" && creating.clientId === c.id && (
                    <InlineCreate nested placeholder="Название проекта" onDone={(name) => (name && createProject(name, c.id), setCreating(null))} />
                  )}
                </Group>
              ))}
            </div>
          </div>
          <div>
            <Heading onAdd={() => setCreating({ kind: "project" })} addLabel="Новый проект">
              Проекты
            </Heading>
            {creating?.kind === "project" && !creating.clientId && (
              <InlineCreate placeholder="Название проекта" onDone={(name) => (name && createProject(name), setCreating(null))} />
            )}
            <div className="space-y-0.5">{loose.map((p) => boxItem(p))}</div>
          </div>
          {q && archivedHits.length > 0 && (
            <div>
              <Heading>В архиве</Heading>
              <div className="space-y-0.5">
                {archivedHits.map((p) => (
                  <Item key={p.id} to="/v2/archive" icon={<Archive className="h-[18px] w-[18px]" />} label={p.name} />
                ))}
              </div>
            </div>
          )}
          {q && groups.length === 0 && loose.length === 0 && archivedHits.length === 0 && (
            <p className="px-3 text-[13px] text-white/40">Ничего не нашлось по «{query.trim()}»</p>
          )}
        </div>

        <div className="space-y-0.5 pt-3">
          <Item to="/v2/archive" icon={<Archive className="h-[18px] w-[18px]" />} label="Архив" />
          <Item to="/v2/settings" icon={<Settings2 className="h-[18px] w-[18px]" />} label="Настройки" />
          <Item to="/" icon={<ArrowUpLeft className="h-[18px] w-[18px]" />} label="Прежний интерфейс" />
        </div>
      </aside>

      <main className="my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-[#141416]">
        <Outlet />
      </main>

      {menu && <BoxMenu {...menu} onClose={() => setMenu(null)} />}
      <QuickAddDialog key={boxMatch?.params.id ?? "none"} defaultProjectId={boxMatch?.params.id} />

      <ReminderEngine />
      <MeetingSyncEngine />
      <CalendarSyncEngine />
    </div>
  );
}


function Heading({ children, onAdd, addLabel }: { children: ReactNode; onAdd?: () => void; addLabel?: string }) {
  return (
    <div className="group/h flex items-center px-3 pb-2">
      <span className="flex-1 text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">{children}</span>
      {onAdd && (
        <button type="button" onClick={onAdd} aria-label={addLabel} title={addLabel} className="text-white/35 hover:text-white/85">
          <Plus className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function Item({
  to,
  icon,
  label,
  count,
  end,
  nested,
  onContextMenu,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  count?: number;
  end?: boolean;
  nested?: boolean;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onContextMenu={onContextMenu}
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

/** A client: folds its boxes away; «+» on hover adds a project to it. */
function Group({ name, onAdd, children }: { name: string; onAdd: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <div className="group/g flex items-center rounded-lg pr-3 hover:bg-white/[0.04]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 px-3 py-[7px] text-[14px] text-white/65 hover:text-white/90"
        >
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
          <Folder className="h-4 w-4 shrink-0 opacity-80" />
          <span className="truncate">{name}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            onAdd();
          }}
          aria-label="Новый проект клиента"
          title="Новый проект"
          className="text-white/35 opacity-0 hover:text-white/85 group-hover/g:opacity-100"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {open && <div className="space-y-0.5">{children}</div>}
    </div>
  );
}

function InlineCreate({ placeholder, nested, onDone }: { placeholder: string; nested?: boolean; onDone: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(value.trim());
        if (e.key === "Escape") onDone("");
      }}
      onBlur={() => onDone(value.trim())}
      placeholder={placeholder}
      className={cn(
        "mb-1 block w-full rounded-lg bg-white/[0.06] px-3 py-[7px] text-[14px] text-white outline-none placeholder:text-white/35",
        nested && "ml-6 w-[calc(100%-1.5rem)]"
      )}
    />
  );
}

/** Right-click on a box: rename it, or finish it (→ archive). */
function BoxMenu({ x, y, id, onClose }: { x: number; y: number; id: string; onClose: () => void }) {
  const { projects, archiveProject, updateProject } = useData();
  const navigate = useNavigate();
  const project = projects.find((p) => p.id === id);
  const [renaming, setRenaming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  if (!project) return null;
  const item = "block w-full rounded-md px-3 py-1.5 text-left text-[13px] hover:bg-white/[0.07]";
  return (
    <div
      ref={ref}
      style={{ left: Math.min(x, window.innerWidth - 220), top: Math.min(y, window.innerHeight - 120) }}
      className="fixed z-50 w-52 rounded-xl border border-white/[0.08] bg-[#1c1c1f] p-1 text-white/85"
    >
      {renaming ? (
        <InlineCreate
          placeholder={project.name}
          onDone={(name) => {
            if (name) updateProject(id, { name });
            onClose();
          }}
        />
      ) : (
        <>
          <button type="button" className={item} onClick={() => setRenaming(true)}>
            Переименовать
          </button>
          <button
            type="button"
            className={item}
            onClick={() => {
              archiveProject(id);
              onClose();
              if (location.pathname === `/v2/box/${id}`) navigate("/v2");
            }}
          >
            Завершить
          </button>
        </>
      )}
    </div>
  );
}
