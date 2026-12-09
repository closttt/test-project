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
import { useToast } from "@/store/ToastProvider";
import { useUI } from "@/store/UIProvider";
import { ACCENTS } from "@/types";

import { ACCENT, accentVars } from "./accent";
import { boxTasks, groupBoxes } from "./model";

/**
 * Shell of the simplified CRM (/v2). Sidebar, top to bottom:
 *  - Сегодня (the whole app is «focus» now: today's tasks and meetings, nothing else),
 *    Задачи (today / week board), Входящие, Заметки, База знаний, Ученики;
 *  - КЛИЕНТЫ as groups holding their project boxes, ПРОЕКТЫ without a client — «+» creates;
 *    right-click a box, a client or a heading → SidebarMenu (new / rename / move / finish / delete);
 *    drag a box onto a client (or onto «Проекты») to move it there;
 *  - Архив, Настройки, the classic interface.
 * Runs the headless engines the classic layout runs (reminders, calendar / meeting sync) —
 * but not the XP one: gamification is gone here.
 */
export function V2Layout() {
  const { tasks, clients, projects, addClient, addProject, updateProject, settings } = useData();
  const { toast } = useToast();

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

  const [menu, setMenu] = useState<{ x: number; y: number; target: MenuTarget } | null>(null);

  // Drag a box onto a client (or onto «Проекты» — no client). Native drag and drop: the box row is
  // a link, so the browser's own drag showed its URL — the row itself is the drag image instead.
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const LOOSE = "__loose";
  const dragBox = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      e.dataTransfer.clearData();
      e.dataTransfer.setData("application/x-crm-box", id);
      e.dataTransfer.effectAllowed = "move";
      const r = e.currentTarget.getBoundingClientRect();
      e.dataTransfer.setDragImage(e.currentTarget, e.clientX - r.left, e.clientY - r.top);
      setDragging(id);
    },
    onDragEnd: () => {
      setDragging(null);
      setDropOn(null);
    },
  });
  const dropZone = (clientId: string | undefined) => {
    const key = clientId ?? LOOSE;
    const box = dragging ? projects.find((p) => p.id === dragging) : undefined;
    const accepts = !!box && (box.clientId ?? undefined) !== clientId && !(clientId === undefined && box.clientId && !clients.some((c) => c.id === box.clientId));
    return {
      highlight: accepts && dropOn === key,
      props: {
        onDragOver: (e: React.DragEvent<HTMLElement>) => {
          if (!accepts) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dropOn !== key) setDropOn(key);
        },
        onDragLeave: (e: React.DragEvent<HTMLElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOn((k) => (k === key ? null : k));
        },
        onDrop: (e: React.DragEvent<HTMLElement>) => {
          e.preventDefault();
          setDropOn(null);
          setDragging(null);
          if (!box || !accepts) return;
          const before = box.clientId;
          updateProject(box.id, { clientId });
          const to = clientId ? clients.find((c) => c.id === clientId)?.name : undefined;
          toast(to ? `«${box.name}» → ${to}` : `«${box.name}» теперь без клиента`, {
            actionLabel: "Вернуть",
            onAction: () => updateProject(box.id, { clientId: before }),
          });
        },
      },
    };
  };
  const [creating, setCreating] = useState<Creating>(null);
  const openMenu = (target: MenuTarget) => (e: React.MouseEvent) => {
    // A text field keeps the system menu (paste, spelling).
    if ((e.target as HTMLElement).closest("input, textarea")) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, target });
  };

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
      onContextMenu={openMenu({ kind: "project", id: p.id })}
      dragProps={dragBox(p.id)}
      dimmed={dragging === p.id}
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

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1" onContextMenu={openMenu({ kind: "heading", of: "projects" })}>
          <div>
            <Heading onAdd={() => setCreating({ kind: "client" })} addLabel="Новый клиент" onContextMenu={openMenu({ kind: "heading", of: "clients" })}>
              Клиенты
            </Heading>
            {creating?.kind === "client" && (
              <InlineCreate placeholder="Имя клиента" onDone={(name) => (name && createClient(name), setCreating(null))} />
            )}
            <div className="space-y-0.5">
              {groups.map((g) => (
                <Group
                  key={g.client.id}
                  name={g.client.name}
                  drop={dropZone(g.client.id)}
                  onAdd={() => setCreating({ kind: "project", clientId: g.client.id })}
                  onContextMenu={openMenu({ kind: "client", id: g.client.id })}
                  creating={creating?.kind === "project" && creating.clientId === g.client.id}
                >
                  {creating?.kind === "project" && creating.clientId === g.client.id && (
                    <InlineCreate nested placeholder="Название проекта" onDone={(name) => (name && createProject(name, g.client.id), setCreating(null))} />
                  )}
                  {g.boxes.map((p) => boxItem(p, true))}
                </Group>
              ))}
              {!q && emptyGroups.map((c) => (
                <Group
                  key={c.id}
                  name={c.name}
                  drop={dropZone(c.id)}
                  onAdd={() => setCreating({ kind: "project", clientId: c.id })}
                  onContextMenu={openMenu({ kind: "client", id: c.id })}
                  creating={creating?.kind === "project" && creating.clientId === c.id}
                >
                  {creating?.kind === "project" && creating.clientId === c.id && (
                    <InlineCreate nested placeholder="Название проекта" onDone={(name) => (name && createProject(name, c.id), setCreating(null))} />
                  )}
                </Group>
              ))}
            </div>
          </div>
          <div
            {...dropZone(undefined).props}
            className={cn("rounded-lg transition-colors", dropZone(undefined).highlight && "bg-white/[0.06] ring-1 ring-white/20")}
          >
            <Heading onAdd={() => setCreating({ kind: "project" })} addLabel="Новый проект" onContextMenu={openMenu({ kind: "heading", of: "projects" })}>
              Проекты
            </Heading>
            {creating?.kind === "project" && !creating.clientId && (
              <InlineCreate placeholder="Название проекта" onDone={(name) => (name && createProject(name), setCreating(null))} />
            )}
            <div className="space-y-0.5">{loose.map((p) => boxItem(p))}</div>
            {dragging && loose.length === 0 && projects.find((p) => p.id === dragging)?.clientId && (
              <div className="mx-1 rounded-lg border border-dashed border-white/15 px-3 py-2 text-[12px] text-white/40">Сюда — без клиента</div>
            )}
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

      {menu && <SidebarMenu key={`${menu.x}:${menu.y}`} {...menu} onCreate={setCreating} onClose={() => setMenu(null)} />}
      <QuickAddDialog key={boxMatch?.params.id ?? "none"} defaultProjectId={boxMatch?.params.id} />

      <ReminderEngine />
      <MeetingSyncEngine />
      <CalendarSyncEngine />
    </div>
  );
}


type Creating = null | { kind: "client" } | { kind: "project"; clientId?: string };
/** What was right-clicked in the sidebar. */
type MenuTarget = { kind: "project"; id: string } | { kind: "client"; id: string } | { kind: "heading"; of: "clients" | "projects" };

function Heading({
  children,
  onAdd,
  addLabel,
  onContextMenu,
}: {
  children: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  return (
    <div className="group/h flex items-center px-3 pb-2" onContextMenu={onContextMenu}>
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
  dragProps,
  dimmed,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  count?: number;
  end?: boolean;
  nested?: boolean;
  onContextMenu?: (e: React.MouseEvent) => void;
  dragProps?: Pick<React.HTMLAttributes<HTMLElement>, "onDragStart" | "onDragEnd"> & { draggable: boolean };
  /** The row being dragged — faded where it was. */
  dimmed?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onContextMenu={onContextMenu}
      {...dragProps}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-[7px] text-[14px] transition-colors",
          nested && "pl-9",
          dimmed && "opacity-40",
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
function Group({
  name,
  onAdd,
  onContextMenu,
  creating,
  drop,
  children,
}: {
  name: string;
  /** Drop target for a dragged box (see dropZone in V2Layout). */
  drop?: { highlight: boolean; props: Pick<React.HTMLAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop"> };
  onAdd: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  /** A new project is being typed into this client — unfold it so the field is visible. */
  creating?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (creating) setOpen(true);
  }, [creating]);
  return (
    <div {...drop?.props} className={cn("rounded-lg transition-colors", drop?.highlight && "bg-white/[0.06] ring-1 ring-white/20")}>
      <div className="group/g flex items-center rounded-lg pr-3 hover:bg-white/[0.04]" onContextMenu={onContextMenu}>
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

function InlineCreate({
  placeholder,
  nested,
  initial = "",
  onDone,
}: {
  placeholder: string;
  nested?: boolean;
  initial?: string;
  onDone: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  // Once only: Enter creates, and the field then leaves the tree (a client's first project moves
  // its group to another list) — the blur that follows created the same project a second time.
  const done = useRef(false);
  const finish = (v: string) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(value.trim());
        if (e.key === "Escape") finish("");
      }}
      onBlur={() => finish(value.trim())}
      placeholder={placeholder}
      className={cn(
        "mb-1 block w-full rounded-lg bg-white/[0.06] px-3 py-[7px] text-[14px] text-white outline-none placeholder:text-white/35",
        nested && "ml-6 w-[calc(100%-1.5rem)]"
      )}
    />
  );
}

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/**
 * Right-click menu of the sidebar.
 *  - project: new project next to it, rename, move to another client, finish (→ archive), delete;
 *  - client: new project of the client, rename, delete (its projects stay, without a client);
 *  - «Клиенты» / «Проекты» heading: new client / new project.
 * Delete asks once inside the menu, then a toast offers «Вернуть» — undo puts the links back too.
 */
function SidebarMenu({
  x,
  y,
  target,
  onCreate,
  onClose,
}: {
  x: number;
  y: number;
  target: MenuTarget;
  onCreate: (c: Creating) => void;
  onClose: () => void;
}) {
  const {
    tasks,
    notes,
    meetings,
    clients,
    projects,
    archiveProject,
    updateProject,
    deleteProject,
    restoreProject,
    updateTask,
    updateNote,
    updateClient,
    deleteClient,
    restoreClient,
    updateMeeting,
  } = useData();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useState<"main" | "rename" | "move" | "confirm">("main");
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

  // Keep the menu on screen once it has its real size.
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y, view]);

  const project = target.kind === "project" ? projects.find((p) => p.id === target.id) : undefined;
  const client = target.kind === "client" ? clients.find((c) => c.id === target.id) : undefined;
  if (target.kind === "project" && !project) return null;
  if (target.kind === "client" && !client) return null;

  const item = "flex w-full items-center rounded-md px-3 py-1.5 text-left text-[13px] hover:bg-white/[0.07]";
  const danger = `${item} text-risk hover:bg-risk/10`;
  const sep = <div className="mx-2 my-1 border-t border-white/[0.06]" />;
  const create = (c: Creating) => {
    onCreate(c);
    onClose();
  };

  const removeProject = () => {
    if (!project) return;
    const id = project.id;
    const taskLinks = tasks.filter((t) => t.projectId === id).map((t) => ({ id: t.id, section: t.section }));
    const noteIds = notes.filter((n) => n.linkedProjectId === id).map((n) => n.id);
    deleteProject(id);
    onClose();
    if (location.pathname === `/v2/box/${id}`) navigate("/v2/inbox");
    toast(`Проект «${project.name}» удалён`, {
      actionLabel: "Вернуть",
      onAction: () => {
        restoreProject(project);
        taskLinks.forEach((t) => updateTask(t.id, { projectId: id, section: t.section }));
        noteIds.forEach((n) => updateNote(n, { linkedProjectId: id }));
      },
    });
  };

  const removeClient = () => {
    if (!client) return;
    const id = client.id;
    const projectIds = projects.filter((p) => p.clientId === id).map((p) => p.id);
    const meetingIds = meetings.filter((m) => m.clientId === id).map((m) => m.id);
    deleteClient(id);
    onClose();
    toast(`Клиент «${client.name}» удалён`, {
      actionLabel: "Вернуть",
      onAction: () => {
        restoreClient(client);
        projectIds.forEach((p) => updateProject(p, { clientId: id }));
        meetingIds.forEach((m) => updateMeeting(m, { clientId: id }));
      },
    });
  };

  let body: ReactNode;
  if (view === "rename") {
    const current = project?.name ?? client?.name ?? "";
    body = (
      <InlineCreate
        placeholder={current}
        initial={current}
        onDone={(name) => {
          if (name && name !== current) {
            if (project) updateProject(project.id, { name });
            if (client) updateClient(client.id, { name });
          }
          onClose();
        }}
      />
    );
  } else if (view === "move" && project) {
    const others = [...clients].sort((a, b) => a.name.localeCompare(b.name, "ru"));
    body = (
      <>
        <div className="px-3 pb-1 pt-1.5 text-[11px] uppercase tracking-[0.12em] text-white/35">Перенести к клиенту</div>
        <div className="max-h-64 overflow-y-auto">
          {project.clientId && (
            <button type="button" className={item} onClick={() => (updateProject(project.id, { clientId: undefined }), onClose())}>
              Без клиента
            </button>
          )}
          {others
            .filter((c) => c.id !== project.clientId)
            .map((c) => (
              <button key={c.id} type="button" className={item} onClick={() => (updateProject(project.id, { clientId: c.id }), onClose())}>
                <Folder className="mr-2 h-3.5 w-3.5 shrink-0 opacity-60" />
                <span className="truncate">{c.name}</span>
              </button>
            ))}
        </div>
      </>
    );
  } else if (view === "confirm") {
    const open = project ? tasks.filter((t) => t.projectId === project.id && !t.archivedAt && !t.done).length : 0;
    const boxes = client ? projects.filter((p) => p.clientId === client.id && !p.archivedAt).length : 0;
    const note = project
      ? open
        ? `${open} ${plural(open, "открытая задача перейдёт", "открытые задачи перейдут", "открытых задач перейдут")} во «Входящие».`
        : "Задач в проекте нет."
      : boxes
        ? `${boxes} ${plural(boxes, "проект останется", "проекта останутся", "проектов останутся")} — без клиента.`
        : "Проектов у клиента нет.";
    body = (
      <div className="px-3 py-2">
        <p className="text-[13px] text-white/90">Удалить «{project?.name ?? client?.name}»?</p>
        <p className="mt-1 text-[12px] leading-snug text-white/45">{note}</p>
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" className="rounded-md px-2.5 py-1 text-[12px] text-white/60 hover:bg-white/[0.07]" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            autoFocus
            className="rounded-md bg-risk/15 px-2.5 py-1 text-[12px] text-risk hover:bg-risk/25"
            onClick={project ? removeProject : removeClient}
          >
            Удалить
          </button>
        </div>
      </div>
    );
  } else if (project) {
    body = (
      <>
        <button type="button" className={item} onClick={() => create({ kind: "project", clientId: project.clientId })}>
          Новый проект
        </button>
        {sep}
        <button type="button" className={item} onClick={() => setView("rename")}>
          Переименовать
        </button>
        {(clients.length > 0 || project.clientId) && (
          <button type="button" className={item} onClick={() => setView("move")}>
            Перенести к клиенту…
          </button>
        )}
        <button
          type="button"
          className={item}
          onClick={() => {
            archiveProject(project.id);
            onClose();
            if (location.pathname === `/v2/box/${project.id}`) navigate("/v2");
          }}
        >
          Завершить
        </button>
        {sep}
        <button type="button" className={danger} onClick={() => setView("confirm")}>
          Удалить
        </button>
      </>
    );
  } else if (client) {
    body = (
      <>
        <button type="button" className={item} onClick={() => create({ kind: "project", clientId: client.id })}>
          Новый проект
        </button>
        {sep}
        <button type="button" className={item} onClick={() => setView("rename")}>
          Переименовать
        </button>
        {sep}
        <button type="button" className={danger} onClick={() => setView("confirm")}>
          Удалить клиента
        </button>
      </>
    );
  } else {
    body = (
      <>
        <button type="button" className={item} onClick={() => create({ kind: "client" })}>
          Новый клиент
        </button>
        <button type="button" className={item} onClick={() => create({ kind: "project" })}>
          Новый проект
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
      className="fixed z-50 w-56 rounded-xl border border-white/[0.08] bg-[#1c1c1f] p-1 text-white/85 shadow-xl"
    >
      {body}
    </div>
  );
}
