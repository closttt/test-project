import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type {
  AppData,
  Client,
  Student,
  Project,
  Task,
  Subtask,
  Note,
  Meeting,
  Payment,
  Touch,
  RiskLevel,
  Settings,
  SavedView,
  Gamification,
  PomodoroSession,
  Recurrence,
  ProjectTemplateTask,
  PlanBlock,
  PlanTemplate,
  Priority,
  Routine,
} from "@/types";
import { ACCENTS } from "@/types";
import { loadData, createDebouncedSaver, migrate, STORAGE_KEY } from "@/lib/storage";
import {
  cloudSyncEnabled,
  fetchRemote,
  pushRemote,
  decideSync,
  loadSyncMeta,
  saveSyncMeta,
  describeSyncError,
  fetchRemoteStamp,
  remoteMovedOn,
  countEntries,
  type CloudSyncStatus,
} from "@/lib/cloudSync";
import { seedData } from "@/lib/seed";
import { uid } from "@/lib/id";
import { addRoutine, deleteRoutine, spawnRoutineTasks, updateRoutine } from "@/lib/routines";
import { syncMeetingTasks } from "@/lib/meetingTasks";
import { daysSince, todayStr, localDayStr } from "@/lib/format";
import { xpForTaskCompletion } from "@/lib/gamification";
import { playPop } from "@/lib/sound";
import { clearUndo } from "@/lib/undoStack";
import { mergeCalendarMeetings } from "@/lib/ical";
import type { ApplyCalendar } from "@/lib/gcal";

/** Consecutive days with completions ending today/yesterday — used to keep bestStreak fresh. */
function streakOf(log: Record<string, number>): number {
  let count = 0;
  const d = new Date();
  if (!log[localDayStr(d)]) d.setDate(d.getDate() - 1);
  while (log[localDayStr(d)]) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

interface DataContextValue extends AppData {
  addClient: (
    input: Omit<Client, "id" | "createdAt" | "tags" | "contacts" | "customFields" | "touches"> &
      Partial<Pick<Client, "tags" | "contacts" | "customFields" | "touches">>
  ) => void;
  updateClient: (id: string, patch: Partial<Client>) => void;
  touchClient: (id: string) => void;
  deleteClient: (id: string) => void;
  restoreClient: (client: Client) => void;
  addPayment: (clientId: string, payment: Omit<Payment, "id">) => void;
  updatePayment: (clientId: string, paymentId: string, patch: Partial<Payment>) => void;
  deletePayment: (clientId: string, paymentId: string) => void;
  addTouch: (clientId: string, touch: Omit<Touch, "id">) => void;
  deleteTouch: (clientId: string, touchId: string) => void;
  addStudent: (
    input: Omit<Student, "id" | "createdAt" | "payments" | "tags" | "active"> &
      Partial<Pick<Student, "payments" | "tags" | "active">>
  ) => void;
  updateStudent: (id: string, patch: Partial<Student>) => void;
  deleteStudent: (id: string) => void;
  restoreStudent: (student: Student) => void;
  addStudentPayment: (studentId: string, payment: Omit<Payment, "id">) => void;
  updateStudentPayment: (studentId: string, paymentId: string, patch: Partial<Payment>) => void;
  deleteStudentPayment: (studentId: string, paymentId: string) => void;
  /** Returns the new project's id (used by callers that need to act on it right away, e.g. the AI tools). */
  addProject: (input: Omit<Project, "id" | "createdAt">) => string;
  updateProject: (id: string, patch: Partial<Project>) => void;
  addProjectSection: (projectId: string, name: string) => void;
  deleteProjectSection: (projectId: string, name: string) => void;
  renameProjectSection: (projectId: string, oldName: string, newName: string) => void;
  reorderProjectSections: (projectId: string, orderedNames: string[]) => void;
  addProjectComment: (projectId: string, text: string) => void;
  deleteProjectComment: (projectId: string, commentId: string) => void;
  deleteProject: (id: string) => void;
  restoreProject: (project: Project) => void;
  /** Returns the new task's id (used by callers that need to act on it right away, e.g. the AI tools). */
  addTask: (
    input: Omit<
      Task,
      "id" | "createdAt" | "subtasks" | "order" | "tags" | "important" | "recurrence" | "priority" | "spentMin" | "links" | "comments" | "attachments"
    > & {
      subtaskTitles?: string[];
      tags?: string[];
      important?: boolean;
      priority?: Task["priority"];
      recurrence?: Task["recurrence"];
      links?: string[];
    }
  ) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  toggleImportant: (id: string) => void;
  startTimer: (id: string) => void;
  stopTimer: (id: string) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addSubtask: (taskId: string, title: string) => void;
  updateSubtask: (taskId: string, subtaskId: string, patch: Partial<Subtask>) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;
  reorderTasks: (orderedIds: string[]) => void;
  deleteTask: (id: string) => void;
  restoreTask: (task: Task) => void;
  /** Repeating tasks — see lib/routines.ts. */
  addRoutine: (input: { title: string; days: number[]; priority: Priority; projectId?: string }) => void;
  updateRoutine: (id: string, patch: Partial<Omit<Routine, "id" | "createdAt">>) => void;
  deleteRoutine: (id: string) => void;
  archiveTask: (id: string) => void;
  unarchiveTask: (id: string) => void;
  archiveDoneTasks: () => number;
  archiveProject: (id: string) => void;
  unarchiveProject: (id: string) => void;
  archiveNote: (id: string) => void;
  unarchiveNote: (id: string) => void;
  addPomodoroSession: (session: Omit<PomodoroSession, "id" | "date">) => void;
  /** Returns the new note's id (used by callers that need to act on it right away, e.g. the AI tools). */
  addNote: (input: Omit<Note, "id" | "createdAt" | "tags"> & { tags?: string[] }) => string;
  updateNote: (id: string, patch: Partial<Note>) => void;
  /** Persist a manual order for the given note ids (used by drag-to-reorder). */
  reorderNotes: (orderedIds: string[]) => void;
  toggleNotePin: (id: string) => void;
  deleteNote: (id: string) => void;
  restoreNote: (note: Note) => void;
  addMeeting: (input: Omit<Meeting, "id" | "durationMin" | "recurrence"> & { durationMin?: number; recurrence?: Meeting["recurrence"] }) => void;
  updateMeeting: (id: string, patch: Partial<Meeting>) => void;
  deleteMeeting: (id: string) => void;
  restoreMeeting: (meeting: Meeting) => void;
  /** Close/reopen a meeting the same way a task is checked off. */
  toggleMeeting: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  addSavedView: (view: Omit<SavedView, "id">) => void;
  deleteSavedView: (id: string) => void;
  addChecklistTemplate: (name: string, items: string[]) => void;
  deleteChecklistTemplate: (id: string) => void;
  addProjectTemplate: (name: string, sections: string[], tasks: ProjectTemplateTask[]) => void;
  deleteProjectTemplate: (id: string) => void;
  /** Creates a project and immediately seeds it with a template's sections + starter tasks. */
  createProjectFromTemplate: (name: string, templateId: string) => void;
  updateGamification: (patch: Partial<Gamification>) => void;
  /** «Планер»: always arrays here (AppData keeps them optional for old saves). */
  planBlocks: PlanBlock[];
  planTemplates: PlanTemplate[];
  /** Returns the new block's id. */
  addPlanBlock: (input: Omit<PlanBlock, "id">) => string;
  updatePlanBlock: (id: string, patch: Partial<PlanBlock>) => void;
  deletePlanBlock: (id: string) => void;
  restorePlanBlock: (block: PlanBlock) => void;
  addPlanTemplate: (input: Omit<PlanTemplate, "id">) => void;
  updatePlanTemplate: (id: string, patch: Partial<PlanTemplate>) => void;
  deletePlanTemplate: (id: string) => void;
  planDismissed: string[];
  /** Google Calendar sync: merge the feed's occurrences into meetings, report what changed. */
  applyCalendarSync: ApplyCalendar;
  /** Hide / bring back a kanban task's auto-placed copy on one day of the planner. */
  setPlanDismissed: (key: string, dismissed: boolean) => void;
  replaceAll: (data: AppData) => void;
  clientRisk: (client: Client) => RiskLevel;
  /** Full arrays including archived — for export and the Archive page. */
  allTasks: Task[];
  allProjects: Project[];
  allNotes: Note[];
  archivedTasks: Task[];
  archivedProjects: Project[];
  archivedNotes: Note[];
  /** Health of the Supabase mirror (see lib/cloudSync.ts). */
  cloudSync: CloudSyncStatus;
  /** Force this device's state up, overwriting the cloud copy — how a conflict is resolved. */
  cloudPushNow: () => void;
  /** Take the cloud copy, replacing this device's state — the other half of conflict resolution. */
  cloudPullNow: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);

/** Advance a YYYY-MM-DD date by one recurrence step. */
function advanceDate(dateStr: string, rec: Exclude<Recurrence, "none">): string {
  const d = new Date(dateStr);
  if (rec === "daily") {
    d.setDate(d.getDate() + 1);
  } else if (rec === "weekdays") {
    do {
      d.setDate(d.getDate() + 1);
    } while (d.getDay() === 0 || d.getDay() === 6);
  } else if (rec === "weekly") {
    d.setDate(d.getDate() + 7);
  } else if (rec === "monthly-first-monday") {
    d.setMonth(d.getMonth() + 1, 1); // first of next month
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // roll forward to the first Monday
  } else {
    // Plain "monthly": clamp to the target month's last day instead of letting setMonth overflow
    // into the month after (e.g. Jan 31 -> Mar 3, silently skipping Feb, if left unclamped).
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const daysInTargetMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, daysInTargetMonth));
  }
  return localDayStr(d);
}

export function DataProvider({
  children,
  sandboxData,
}: {
  children: ReactNode;
  /**
   * Design-lab only (design-lab-frame.html): start from this snapshot and keep every change in
   * memory — nothing is written to localStorage and the cloud mirror is never touched.
   */
  sandboxData?: AppData;
}) {
  const sandbox = useRef(!!sandboxData).current;
  const [data, setData] = useState<AppData>(() =>
    sandboxData ? migrate(sandboxData) : loadData() ?? seedData()
  );
  // Always the latest state, readable from async callbacks (cloud sync) without re-subscribing.
  const dataRef = useRef(data);
  dataRef.current = data;
  // Debounced so a drag-reorder (Reorder.Group onReorder fires on every pixel moved) doesn't
  // write to localStorage on every intermediate frame — see createDebouncedSaver's docstring for
  // why flush() below is not optional.
  const saverRef = useRef(createDebouncedSaver());

  /**
   * State adopted from ANOTHER window of the same app (the desktop «Сегодня» widget next to the
   * main window, or a second tab). That window already saved it locally and mirrors it to the
   * cloud itself, so this window must neither write it back nor push it again.
   */
  const adoptedRef = useRef<AppData | null>(null);

  useEffect(() => {
    if (sandbox || data === adoptedRef.current) return;
    saverRef.current.schedule(data);
  }, [data, sandbox]);

  // Two windows each hold the whole state in memory: without this, an edit made in one would be
  // erased by the next save of the other. localStorage fires `storage` only in the OTHER windows.
  useEffect(() => {
    if (sandbox) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const next = migrate(JSON.parse(e.newValue) as AppData);
        saverRef.current.cancel();
        // Our own unpushed edit (if any) is superseded by the newer state — don't let it block
        // the refresh-on-focus pull forever.
        dirty.current = false;
        adoptedRef.current = next;
        setData(next);
      } catch {
        /* a half-written or foreign value — keep ours */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [sandbox]);

  // A debounced write still in flight when the tab is closed/hidden/backgrounded would silently
  // drop the user's last edit — flush immediately on every signal that the page might not get
  // another tick. pagehide (not just beforeunload) also covers mobile Safari's bfcache path and
  // simple tab switches; visibilitychange:hidden covers backgrounding without a full unload.
  useEffect(() => {
    if (sandbox) return;
    const flush = () => saverRef.current.flush();
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, []);

  /**
   * Cloud mirror of the whole state (see lib/cloudSync.ts + supabase/app_state.sql). Deliberately
   * layered ON TOP of the local save above, never in place of it: local storage is written first
   * and unconditionally, so a cloud outage or a missing table costs the user nothing.
   */
  const [sync, setSync] = useState<CloudSyncStatus>(() =>
    !sandbox && cloudSyncEnabled() ? { state: "idle" } : { state: "off" }
  );
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Set once the first pull has settled — until then we must not push and clobber the cloud. */
  const pulled = useRef(false);
  /** Local edits not yet mirrored up; blocks the refresh-on-focus pull from discarding them. */
  const dirty = useRef(false);

  // Boot: reconcile with the cloud once.
  useEffect(() => {
    if (sandbox || !cloudSyncEnabled()) return;
    let cancelled = false;
    setSync({ state: "syncing" });
    (async () => {
      try {
        const remote = await fetchRemote();
        if (cancelled) return;
        const meta = loadSyncMeta();
        const decision = decideSync({
          local: dataRef.current,
          remote: remote.data,
          remoteUpdatedAt: remote.updatedAt,
          lastSeenRemoteAt: meta.lastSeenRemoteAt,
        });
        if (decision.action === "pull") {
          setData(migrate(remote.data as AppData));
          saveSyncMeta({ lastSeenRemoteAt: remote.updatedAt ?? undefined });
          setSync({ state: "ok", at: new Date().toISOString(), direction: "pulled" });
        } else if (decision.action === "conflict") {
          // Keep local, say so loudly — the user decides, we never auto-destroy data.
          setSync({
            state: "conflict",
            localCount: decision.localCount,
            remoteCount: decision.remoteCount,
          });
        } else if (decision.action === "skip") {
          setSync({ state: "error", message: "В облаке лежат некорректные данные — они не были применены." });
        } else {
          const at = await pushRemote(dataRef.current);
          if (cancelled) return;
          saveSyncMeta({ lastSeenRemoteAt: at ?? undefined });
          setSync({ state: "ok", at: new Date().toISOString(), direction: "pushed" });
        }
      } catch (e) {
        if (!cancelled) setSync({ state: "error", message: describeSyncError(e) });
      } finally {
        pulled.current = true;
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Mirror every change up, debounced well behind the local save so typing doesn't spam the API.
  useEffect(() => {
    if (sandbox || !cloudSyncEnabled() || !pulled.current) return;
    if (data === adoptedRef.current) return;
    // A conflict is unresolved until the user picks a side — pushing would resolve it by force.
    if (sync.state === "conflict") return;
    dirty.current = true;
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(async () => {
      setSync((s) => (s.state === "conflict" ? s : { state: "syncing" }));
      try {
        // Has another device written since we last synced? A tab left open on the desktop still
        // holds this morning's state; pushing it blind would erase a day of work done on the phone.
        const meta = loadSyncMeta();
        const stamp = await fetchRemoteStamp();
        if (remoteMovedOn(stamp, meta.lastSeenRemoteAt)) {
          const remote = await fetchRemote();
          setSync({
            state: "conflict",
            localCount: countEntries(dataRef.current),
            remoteCount: countEntries(remote.data as AppData),
          });
          return;
        }
        const at = await pushRemote(dataRef.current);
        saveSyncMeta({ lastSeenRemoteAt: at ?? undefined });
        dirty.current = false;
        setSync({ state: "ok", at: new Date().toISOString(), direction: "pushed" });
      } catch (e) {
        setSync({ state: "error", message: describeSyncError(e) });
      }
    }, 2500);
    return () => { if (pushTimer.current) clearTimeout(pushTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  /**
   * Repeating tasks (lib/routines.ts): fill the days ahead with each routine's task. Waits for the
   * boot sync to settle, so a fresh device takes the cloud's routines first instead of spawning its
   * own; re-runs when routines change and when the day turns. A no-op returns the same state.
   */
  const [day, setDay] = useState(() => todayStr());
  useEffect(() => {
    const id = setInterval(() => setDay(todayStr()), 60_000);
    return () => clearInterval(id);
  }, []);
  const syncSettled = sync.state !== "idle" && sync.state !== "syncing";
  useEffect(() => {
    if (sandbox || !syncSettled) return;
    setData((d) => spawnRoutineTasks(d, day, uid));
  }, [sandbox, syncSettled, day, data.routines]);

  // Meetings → tasks (lib/meetingTasks.ts): each meeting from today on is also a task to tick.
  useEffect(() => {
    if (sandbox || !syncSettled) return;
    setData((d) => syncMeetingTasks(d, day));
  }, [sandbox, syncSettled, day, data.meetings]);

  /**
   * Coming back to a tab pulls in whatever the other device did while it sat idle. This is what
   * keeps the guard above from firing in normal use: the stale tab refreshes itself the moment you
   * look at it, so by the time you edit anything it's already on the latest state. Skipped while
   * there are unpushed local edits — adopting the cloud then would throw them away.
   */
  useEffect(() => {
    if (sandbox || !cloudSyncEnabled()) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      if (!pulled.current || dirty.current) return;
      fetchRemote()
        .then((remote) => {
          const meta = loadSyncMeta();
          const decision = decideSync({
            local: dataRef.current,
            remote: remote.data,
            remoteUpdatedAt: remote.updatedAt,
            lastSeenRemoteAt: meta.lastSeenRemoteAt,
          });
          if (decision.action !== "pull") return;
          setData(migrate(remote.data as AppData));
          saveSyncMeta({ lastSeenRemoteAt: remote.updatedAt ?? undefined });
          setSync({ state: "ok", at: new Date().toISOString(), direction: "pulled" });
        })
        .catch(() => { /* offline — the next focus retries */ });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // Apply theme + accent + density to <html> so tokens switch app-wide.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", data.settings.theme === "light");
    root.classList.toggle("dark", data.settings.theme === "dark");
    const hsl = ACCENTS[data.settings.accent].hsl;
    root.style.setProperty("--brand", hsl);
    root.style.setProperty("--ring", hsl);
    root.classList.toggle("density-compact", data.settings.density === "compact");
    // Mirrored so FX primitives can honour the setting without importing the store (lib/effects.ts).
    root.dataset.effects = data.settings.effects ?? "full";
  }, [data.settings.theme, data.settings.accent, data.settings.density, data.settings.effects]);

  const value = useMemo<DataContextValue>(
    () => ({
      ...data,
      // Active views see only non-archived entities; archived live behind /archive + export.
      tasks: data.tasks.filter((t) => !t.archivedAt),
      projects: data.projects.filter((p) => !p.archivedAt),
      notes: data.notes.filter((n) => !n.archivedAt),
      allTasks: data.tasks,
      planBlocks: data.planBlocks ?? [],
      planTemplates: data.planTemplates ?? [],
      planDismissed: data.planDismissed ?? [],
      allProjects: data.projects,
      allNotes: data.notes,
      archivedTasks: data.tasks.filter((t) => t.archivedAt),
      archivedProjects: data.projects.filter((p) => p.archivedAt),
      archivedNotes: data.notes.filter((n) => n.archivedAt),
      cloudSync: sync,
      cloudPushNow: () => {
        setSync({ state: "syncing" });
        pushRemote(dataRef.current)
          .then((at) => {
            saveSyncMeta({ lastSeenRemoteAt: at ?? undefined });
            setSync({ state: "ok", at: new Date().toISOString(), direction: "pushed" });
          })
          .catch((e) => setSync({ state: "error", message: describeSyncError(e) }));
      },
      cloudPullNow: () => {
        setSync({ state: "syncing" });
        fetchRemote()
          .then((remote) => {
            if (!remote.data) {
              setSync({ state: "error", message: "В облаке пока пусто — нечего загружать." });
              return;
            }
            setData(migrate(remote.data as AppData));
            saveSyncMeta({ lastSeenRemoteAt: remote.updatedAt ?? undefined });
            setSync({ state: "ok", at: new Date().toISOString(), direction: "pulled" });
          })
          .catch((e) => setSync({ state: "error", message: describeSyncError(e) }));
      },

      addClient: (input) =>
        setData((d) => ({
          ...d,
          clients: [
            ...d.clients,
            {
              tags: [],
              contacts: [],
              customFields: [],
              touches: [],
              ...input,
              id: uid(),
              createdAt: new Date().toISOString(),
            },
          ],
        })),
      updateClient: (id, patch) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),
      touchClient: (id) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === id ? { ...c, lastActivityAt: new Date().toISOString() } : c
          ),
        })),
      deleteClient: (id) =>
        setData((d) => ({
          ...d,
          clients: d.clients.filter((c) => c.id !== id),
          // Don't leave projects/meetings pointing at a client id that no longer exists.
          projects: d.projects.map((p) => (p.clientId === id ? { ...p, clientId: undefined } : p)),
          meetings: d.meetings.map((m) => (m.clientId === id ? { ...m, clientId: undefined } : m)),
        })),
      restoreClient: (client) =>
        setData((d) => ({ ...d, clients: [...d.clients, client] })),
      addPayment: (clientId, payment) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === clientId
              ? { ...c, payments: [...c.payments, { ...payment, id: uid() }], lastActivityAt: new Date().toISOString() }
              : c
          ),
        })),
      updatePayment: (clientId, paymentId, patch) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === clientId
              ? { ...c, payments: c.payments.map((p) => (p.id === paymentId ? { ...p, ...patch } : p)) }
              : c
          ),
        })),
      deletePayment: (clientId, paymentId) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === clientId ? { ...c, payments: c.payments.filter((p) => p.id !== paymentId) } : c
          ),
        })),
      addTouch: (clientId, touch) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === clientId
              ? { ...c, touches: [...c.touches, { ...touch, id: uid() }], lastActivityAt: new Date().toISOString() }
              : c
          ),
        })),
      deleteTouch: (clientId, touchId) =>
        setData((d) => ({
          ...d,
          clients: d.clients.map((c) =>
            c.id === clientId ? { ...c, touches: c.touches.filter((t) => t.id !== touchId) } : c
          ),
        })),

      addStudent: (input) =>
        setData((d) => ({
          ...d,
          students: [
            ...d.students,
            { active: true, payments: [], tags: [], ...input, id: uid(), createdAt: new Date().toISOString() },
          ],
        })),
      updateStudent: (id, patch) =>
        setData((d) => ({
          ...d,
          students: d.students.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        })),
      deleteStudent: (id) =>
        setData((d) => ({ ...d, students: d.students.filter((s) => s.id !== id) })),
      restoreStudent: (student) =>
        setData((d) => ({ ...d, students: [...d.students, student] })),
      addStudentPayment: (studentId, payment) =>
        setData((d) => ({
          ...d,
          students: d.students.map((s) =>
            s.id === studentId ? { ...s, payments: [...s.payments, { ...payment, id: uid() }] } : s
          ),
        })),
      updateStudentPayment: (studentId, paymentId, patch) =>
        setData((d) => ({
          ...d,
          students: d.students.map((s) =>
            s.id === studentId
              ? { ...s, payments: s.payments.map((p) => (p.id === paymentId ? { ...p, ...patch } : p)) }
              : s
          ),
        })),
      deleteStudentPayment: (studentId, paymentId) =>
        setData((d) => ({
          ...d,
          students: d.students.map((s) =>
            s.id === studentId ? { ...s, payments: s.payments.filter((p) => p.id !== paymentId) } : s
          ),
        })),

      addProject: (input) => {
        const id = uid();
        setData((d) => ({
          ...d,
          projects: [...d.projects, { ...input, id, createdAt: new Date().toISOString() }],
        }));
        return id;
      },
      updateProject: (id, patch) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
      addProjectSection: (projectId, name) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) =>
            p.id === projectId && !(p.sections ?? []).includes(name)
              ? { ...p, sections: [...(p.sections ?? []), name] }
              : p
          ),
        })),
      deleteProjectSection: (projectId, name) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) =>
            p.id === projectId ? { ...p, sections: (p.sections ?? []).filter((s) => s !== name) } : p
          ),
          // Un-assign tasks that were in the removed section.
          tasks: d.tasks.map((t) => (t.projectId === projectId && t.section === name ? { ...t, section: undefined } : t)),
        })),
      renameProjectSection: (projectId, oldName, newName) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) =>
            p.id === projectId
              ? { ...p, sections: (p.sections ?? []).map((s) => (s === oldName ? newName : s)) }
              : p
          ),
          tasks: d.tasks.map((t) =>
            t.projectId === projectId && t.section === oldName ? { ...t, section: newName } : t
          ),
        })),
      reorderProjectSections: (projectId, orderedNames) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) => (p.id === projectId ? { ...p, sections: orderedNames } : p)),
        })),
      addProjectComment: (projectId, text) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) =>
            p.id === projectId
              ? { ...p, comments: [...(p.comments ?? []), { id: uid(), text, at: new Date().toISOString() }] }
              : p
          ),
        })),
      deleteProjectComment: (projectId, commentId) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) =>
            p.id === projectId ? { ...p, comments: (p.comments ?? []).filter((c) => c.id !== commentId) } : p
          ),
        })),
      deleteProject: (id) =>
        setData((d) => ({
          ...d,
          projects: d.projects.filter((p) => p.id !== id),
          // Mirror deleteProjectSection's reparenting — don't leave tasks/notes pointing at a
          // project id that no longer exists.
          tasks: d.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined, section: undefined } : t)),
          notes: d.notes.map((n) => (n.linkedProjectId === id ? { ...n, linkedProjectId: undefined } : n)),
        })),
      restoreProject: (project) =>
        setData((d) => ({ ...d, projects: [...d.projects, project] })),

      addTask: ({ subtaskTitles, tags, important, priority, recurrence, links, ...input }) => {
        const id = uid();
        setData((d) => ({
          ...d,
          tasks: [
            {
              ...input,
              id,
              createdAt: new Date().toISOString(),
              order: -1,
              important: important ?? false,
              priority: priority ?? 0,
              spentMin: 0,
              links: links ?? [],
              comments: [],
              attachments: [],
              recurrence: recurrence ?? "none",
              tags: tags ?? [],
              subtasks: (subtaskTitles ?? [])
                .map((t) => t.trim())
                .filter(Boolean)
                .map((title) => ({ id: uid(), title, done: false })),
            },
            ...d.tasks.map((t) => ({ ...t, order: t.order + 1 })),
          ].map((t, i) => ({ ...t, order: i })),
        }));
        return id;
      },
      updateTask: (id, patch) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        })),
      toggleTask: (id) => {
        // Soft "pop" on completion (fires within the click gesture).
        const t0 = data.tasks.find((t) => t.id === id);
        if (t0 && !t0.done && data.settings.soundEnabled) playPop();
        setData((d) => {
          const target = d.tasks.find((t) => t.id === id);
          const completing = target ? !target.done : false;
          const today = todayStr();
          const completionLog = completing
            ? { ...d.completionLog, [today]: (d.completionLog[today] ?? 0) + 1 }
            : d.completionLog;
          const gamification =
            completing && d.gamification.enabled && target
              ? {
                  ...d.gamification,
                  xp: d.gamification.xp + xpForTaskCompletion(target.priority),
                  bestStreak: Math.max(d.gamification.bestStreak, streakOf(completionLog)),
                }
              : d.gamification;
          // A meeting's task ticks the meeting too (lib/meetingTasks.ts).
          const meetings = target?.meetingId
            ? d.meetings.map((m) =>
                m.id === target.meetingId ? { ...m, done: completing, completedAt: completing ? new Date().toISOString() : undefined } : m
              )
            : d.meetings;
          return {
            ...d,
            completionLog,
            gamification,
            meetings,
            tasks: d.tasks.map((t) => {
              if (t.id !== id) return t;
              // Completing a recurring task reschedules it to the next occurrence (Todoist-style).
              if (!t.done && t.recurrence !== "none" && t.dueDate) {
                return {
                  ...t,
                  dueDate: advanceDate(t.dueDate, t.recurrence),
                  completedAt: new Date().toISOString(),
                  subtasks: t.subtasks.map((s) => ({ ...s, done: false, completedAt: undefined })),
                };
              }
              return { ...t, done: !t.done, completedAt: !t.done ? new Date().toISOString() : undefined };
            }),
          };
        });
      },
      toggleImportant: (id) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) => (t.id === id ? { ...t, important: !t.important } : t)),
        })),
      startTimer: (id) =>
        setData((d) => {
          const now = new Date().toISOString();
          return {
            ...d,
            // Only one timer runs at a time — stop any others first.
            tasks: d.tasks.map((t) => {
              if (t.id === id) return { ...t, timerStartedAt: now };
              if (t.timerStartedAt) {
                const add = Math.round((Date.now() - new Date(t.timerStartedAt).getTime()) / 60000);
                return { ...t, spentMin: t.spentMin + Math.max(0, add), timerStartedAt: undefined };
              }
              return t;
            }),
          };
        }),
      stopTimer: (id) =>
        setData((d) => {
          const t = d.tasks.find((x) => x.id === id);
          const add = t?.timerStartedAt
            ? Math.max(0, Math.round((Date.now() - new Date(t.timerStartedAt).getTime()) / 60000))
            : 0;
          // Focus XP: +1 per 2 tracked minutes, capped per session.
          const focusXp = d.gamification.enabled ? Math.min(30, Math.floor(add / 2)) : 0;
          return {
            ...d,
            gamification: focusXp ? { ...d.gamification, xp: d.gamification.xp + focusXp } : d.gamification,
            tasks: d.tasks.map((x) =>
              x.id === id && x.timerStartedAt
                ? { ...x, spentMin: x.spentMin + add, timerStartedAt: undefined }
                : x
            ),
          };
        }),
      toggleSubtask: (taskId, subtaskId) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  subtasks: t.subtasks.map((s) =>
                    s.id === subtaskId
                      ? { ...s, done: !s.done, completedAt: !s.done ? new Date().toISOString() : undefined }
                      : s
                  ),
                }
              : t
          ),
        })),
      addSubtask: (taskId, title) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.id === taskId
              ? { ...t, subtasks: [...t.subtasks, { id: uid(), title: title.trim(), done: false }] }
              : t
          ),
        })),
      updateSubtask: (taskId, subtaskId, patch) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.id === taskId
              ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subtaskId ? { ...s, ...patch } : s)) }
              : t
          ),
        })),
      deleteSubtask: (taskId, subtaskId) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) =>
            t.id === taskId
              ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) }
              : t
          ),
        })),
      reorderTasks: (orderedIds) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) => {
            const idx = orderedIds.indexOf(t.id);
            return idx === -1 ? t : { ...t, order: idx };
          }),
        })),
      deleteTask: (id) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks
            .filter((t) => t.id !== id)
            // Strip the deleted id out of every other task's dependency list — otherwise a task
            // can stay "blocked" forever by a dependency that no longer exists.
            .map((t) => (t.blockedBy?.includes(id) ? { ...t, blockedBy: t.blockedBy.filter((b) => b !== id) } : t)),
        })),
      restoreTask: (task) => setData((d) => ({ ...d, tasks: [...d.tasks, task] })),
      addRoutine: (input) => setData((d) => addRoutine(d, input, uid())),
      updateRoutine: (id, patch) => setData((d) => updateRoutine(d, id, patch, todayStr())),
      deleteRoutine: (id) => setData((d) => deleteRoutine(d, id, todayStr())),
      archiveTask: (id) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) => (t.id === id ? { ...t, archivedAt: new Date().toISOString() } : t)),
        })),
      unarchiveTask: (id) =>
        setData((d) => ({
          ...d,
          tasks: d.tasks.map((t) => (t.id === id ? { ...t, archivedAt: undefined } : t)),
        })),
      archiveDoneTasks: () => {
        const n = data.tasks.filter((t) => t.done && !t.archivedAt).length;
        setData((d) => {
          const now = new Date().toISOString();
          return {
            ...d,
            tasks: d.tasks.map((t) => (t.done && !t.archivedAt ? { ...t, archivedAt: now } : t)),
          };
        });
        return n;
      },
      archiveProject: (id) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) => (p.id === id ? { ...p, archivedAt: new Date().toISOString() } : p)),
        })),
      unarchiveProject: (id) =>
        setData((d) => ({
          ...d,
          projects: d.projects.map((p) => (p.id === id ? { ...p, archivedAt: undefined } : p)),
        })),
      archiveNote: (id) =>
        setData((d) => ({
          ...d,
          notes: d.notes.map((n) => (n.id === id ? { ...n, archivedAt: new Date().toISOString() } : n)),
        })),
      unarchiveNote: (id) =>
        setData((d) => ({
          ...d,
          notes: d.notes.map((n) => (n.id === id ? { ...n, archivedAt: undefined } : n)),
        })),
      addPomodoroSession: (session) =>
        setData((d) => {
          const focusXp =
            d.gamification.enabled && session.kind === "work" ? Math.min(20, Math.round(session.minutes / 3)) : 0;
          return {
            ...d,
            gamification: focusXp ? { ...d.gamification, xp: d.gamification.xp + focusXp } : d.gamification,
            pomodoroSessions: [
              ...d.pomodoroSessions,
              { ...session, id: uid(), date: todayStr() },
            ],
            // Credit tracked minutes to the linked task, like the manual timer does.
            tasks:
              session.kind === "work" && session.taskId
                ? d.tasks.map((t) =>
                    t.id === session.taskId ? { ...t, spentMin: t.spentMin + session.minutes } : t
                  )
                : d.tasks,
          };
        }),

      addNote: (input) => {
        const id = uid();
        setData((d) => ({
          ...d,
          notes: [...d.notes, { tags: [], ...input, id, createdAt: new Date().toISOString() }],
        }));
        return id;
      },
      updateNote: (id, patch) =>
        setData((d) => ({
          ...d,
          notes: d.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
        })),
      reorderNotes: (orderedIds) =>
        setData((d) => ({
          ...d,
          notes: d.notes.map((n) => {
            const idx = orderedIds.indexOf(n.id);
            return idx === -1 ? n : { ...n, order: idx };
          }),
        })),
      toggleNotePin: (id) =>
        setData((d) => ({
          ...d,
          notes: d.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
        })),
      deleteNote: (id) => setData((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) })),
      restoreNote: (note) => setData((d) => ({ ...d, notes: [...d.notes, note] })),

      addMeeting: ({ durationMin, recurrence, ...input }) =>
        setData((d) => ({
          ...d,
          meetings: [
            ...d.meetings,
            { ...input, id: uid(), durationMin: durationMin ?? 30, recurrence: recurrence ?? "none" },
          ],
        })),
      updateMeeting: (id, patch) =>
        setData((d) => ({
          ...d,
          meetings: d.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),
      deleteMeeting: (id) =>
        setData((d) => ({ ...d, meetings: d.meetings.filter((m) => m.id !== id) })),
      restoreMeeting: (meeting) =>
        setData((d) => ({ ...d, meetings: [...d.meetings, meeting] })),
      toggleMeeting: (id) => {
        // Soft "pop" on completion, same gesture as a task (fires within the click).
        const m0 = data.meetings.find((m) => m.id === id);
        if (m0 && !m0.done && data.settings.soundEnabled) playPop();
        setData((d) => {
          const m = d.meetings.find((x) => x.id === id);
          if (!m) return d;
          const done = !m.done;
          const at = done ? new Date().toISOString() : undefined;
          // …and the meeting's task with it, counted as a task done (lib/meetingTasks.ts).
          const linked = d.tasks.find((t) => t.meetingId === id);
          const today = todayStr();
          const completionLog =
            linked && done && !linked.done ? { ...d.completionLog, [today]: (d.completionLog[today] ?? 0) + 1 } : d.completionLog;
          return {
            ...d,
            completionLog,
            meetings: d.meetings.map((x) => (x.id === id ? { ...x, done, completedAt: at } : x)),
            tasks: linked ? d.tasks.map((t) => (t.id === linked.id ? { ...t, done, completedAt: at } : t)) : d.tasks,
          };
        });
      },

      updateSettings: (patch) =>
        setData((d) => ({ ...d, settings: { ...d.settings, ...patch } })),
      addSavedView: (view) =>
        setData((d) => ({
          ...d,
          settings: { ...d.settings, savedViews: [...d.settings.savedViews, { ...view, id: uid() }] },
        })),
      deleteSavedView: (id) =>
        setData((d) => ({
          ...d,
          settings: { ...d.settings, savedViews: d.settings.savedViews.filter((v) => v.id !== id) },
        })),
      addChecklistTemplate: (name, items) =>
        setData((d) => ({
          ...d,
          settings: {
            ...d.settings,
            checklistTemplates: [...d.settings.checklistTemplates, { id: uid(), name, items }],
          },
        })),
      deleteChecklistTemplate: (id) =>
        setData((d) => ({
          ...d,
          settings: {
            ...d.settings,
            checklistTemplates: d.settings.checklistTemplates.filter((t) => t.id !== id),
          },
        })),
      addProjectTemplate: (name, sections, tasks) =>
        setData((d) => ({
          ...d,
          settings: {
            ...d.settings,
            projectTemplates: [...d.settings.projectTemplates, { id: uid(), name, sections, tasks }],
          },
        })),
      deleteProjectTemplate: (id) =>
        setData((d) => ({
          ...d,
          settings: {
            ...d.settings,
            projectTemplates: d.settings.projectTemplates.filter((t) => t.id !== id),
          },
        })),
      createProjectFromTemplate: (name, templateId) =>
        setData((d) => {
          const tpl = d.settings.projectTemplates.find((t) => t.id === templateId);
          const projectId = uid();
          const newProject: Project = {
            id: projectId,
            name,
            status: "active",
            sections: tpl?.sections ?? [],
            createdAt: new Date().toISOString(),
          };
          const startOrder = d.tasks.length;
          const newTasks: Task[] = (tpl?.tasks ?? []).map((t, i) => ({
            id: uid(),
            title: t.title,
            projectId,
            section: t.section,
            done: false,
            important: false,
            priority: 0,
            links: [],
            comments: [],
            attachments: [],
            recurrence: "none",
            spentMin: 0,
            tags: [],
            subtasks: [],
            order: startOrder + i,
            createdAt: new Date().toISOString(),
          }));
          return { ...d, projects: [...d.projects, newProject], tasks: [...d.tasks, ...newTasks] };
        }),
      updateGamification: (patch) =>
        setData((d) => ({ ...d, gamification: { ...d.gamification, ...patch } })),

      addPlanBlock: (input) => {
        const id = uid();
        setData((d) => ({ ...d, planBlocks: [...(d.planBlocks ?? []), { ...input, id }] }));
        return id;
      },
      updatePlanBlock: (id, patch) =>
        setData((d) => ({ ...d, planBlocks: (d.planBlocks ?? []).map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
      deletePlanBlock: (id) =>
        setData((d) => ({ ...d, planBlocks: (d.planBlocks ?? []).filter((b) => b.id !== id) })),
      restorePlanBlock: (block) =>
        setData((d) => ({ ...d, planBlocks: [...(d.planBlocks ?? []).filter((b) => b.id !== block.id), block] })),
      addPlanTemplate: (input) =>
        setData((d) => ({ ...d, planTemplates: [...(d.planTemplates ?? []), { ...input, id: uid() }] })),
      updatePlanTemplate: (id, patch) =>
        setData((d) => ({ ...d, planTemplates: (d.planTemplates ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      applyCalendarSync: (occ, windowFrom) => {
        const r = mergeCalendarMeetings(dataRef.current.meetings, occ, windowFrom, uid);
        if (r.meetings !== dataRef.current.meetings) setData((d) => ({ ...d, meetings: mergeCalendarMeetings(d.meetings, occ, windowFrom, uid).meetings }));
        return { added: r.added, updated: r.updated, removed: r.removed };
      },
      setPlanDismissed: (key, dismissed) =>
        setData((d) => {
          const rest = (d.planDismissed ?? []).filter((k) => k !== key);
          return { ...d, planDismissed: dismissed ? [...rest, key] : rest };
        }),
      deletePlanTemplate: (id) =>
        setData((d) => ({ ...d, planTemplates: (d.planTemplates ?? []).filter((t) => t.id !== id) })),
      replaceAll: (next) => {
        // A pending undo entry from before the replacement would restore an object into a
        // dataset it no longer belongs to — drop the stack along with swapping the data.
        clearUndo();
        setData(next);
      },

      clientRisk: (client) => {
        const days = daysSince(client.lastActivityAt);
        if (days >= data.settings.riskRiskDays) return "risk";
        if (days >= data.settings.riskAttentionDays) return "attention";
        return "none";
      },
    }),
    [data, sync]
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used within DataProvider");
  return ctx;
}
