import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import { CheckCheck, ListChecks, Plus, StickyNote } from "lucide-react";

import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import type { Note } from "@/types";

import { Composer } from "./Composer";
import { ago, boxTasks, byPriority, plural, type BoxId } from "./model";
import { Progress, Section } from "./Section";
import { Screen } from "./Screen";
import { TaskItem } from "./TaskItem";

/**
 * A box — a project, or «Входящие» (route /v2/inbox) for what belongs to none. One scroll with
 * its sections: Задачи (progress, quick add, open by priority, done folded) and Заметки (cards
 * that open in place). The right column is the box's table of contents, as in Context Box.
 */
export default function BoxScreen({ inbox = false }: { inbox?: boolean }) {
  const { id } = useParams();
  const { tasks, notes, projects, clients, addTask, addNote } = useData();
  const box: BoxId = inbox ? "inbox" : (id ?? "inbox");
  const project = inbox ? undefined : projects.find((p) => p.id === id);
  const client = project?.clientId ? clients.find((c) => c.id === project.clientId) : undefined;

  const all = useMemo(() => boxTasks(tasks, box), [tasks, box]);
  const open = all.filter((t) => !t.done).sort(byPriority);
  const done = all.filter((t) => t.done).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const boxNotes = useMemo(
    () =>
      notes
        .filter((n) => !n.archivedAt && (inbox ? !n.linkedProjectId && !n.linkedClientId : n.linkedProjectId === id))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)),
    [notes, inbox, id]
  );

  const [draft, setDraft] = useState("");
  const addFromSection = () => {
    const title = draft.trim();
    if (!title) return;
    addTask({ title, done: false, projectId: project?.id });
    setDraft("");
  };
  const [openNote, setOpenNote] = useState<string | null>(null);
  const newNote = () => {
    const nid = addNote({ title: "", body: "", pinned: false, linkedProjectId: project?.id });
    setOpenNote(nid);
  };

  if (!inbox && !project) return <Navigate to="/v2" replace />;
  const title = project?.name ?? "Входящие";

  const jump = (sid: string) => document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <Screen
      title={title}
      subtitle={client?.name ?? (inbox ? "всё, что ещё не разложено по проектам" : undefined)}
      composer={<Composer box={box} placeholder={inbox ? "Записать во входящие…" : `Добавить в «${title}»…`} />}
      aside={
        <div className="flex h-full flex-col">
          <div className="pb-3 text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">Разделы</div>
          <OutlineLink icon={<ListChecks className="h-4 w-4" />} label="Задачи" count={open.length} onClick={() => jump("box-tasks")} />
          <OutlineLink icon={<StickyNote className="h-4 w-4" />} label="Заметки" count={boxNotes.length} onClick={() => jump("box-notes")} />
        </div>
      }
    >
      <Section
        id="box-tasks"
        icon={<ListChecks className="h-[18px] w-[18px]" />}
        title="Задачи"
        extra={all.length > 0 ? <Progress done={done.length} total={all.length} /> : undefined}
      >
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-white/[0.04] px-4 py-2.5">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addFromSection()}
            placeholder="Новая задача…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-white/90 outline-none placeholder:text-white/35"
          />
          <button type="button" onClick={addFromSection} aria-label="Добавить задачу" className="text-white/45 hover:text-white/90">
            <Plus className="h-5 w-5" />
          </button>
        </div>
        {open.map((t) => (
          <TaskItem key={t.id} task={t} />
        ))}
        {open.length === 0 && <p className="px-3 py-4 text-[14px] text-white/40">Открытых задач нет.</p>}
        {done.length > 0 && <DoneFold count={done.length}>{done.map((t) => <TaskItem key={t.id} task={t} />)}</DoneFold>}
      </Section>

      <Section
        id="box-notes"
        icon={<StickyNote className="h-[18px] w-[18px]" />}
        title="Заметки"
        extra={boxNotes.length ? plural(boxNotes.length, "заметка", "заметки", "заметок") : undefined}
        action={
          <button type="button" onClick={newNote} className="inline-flex items-center gap-1 text-[13px] text-white/55 hover:text-white/90">
            <Plus className="h-4 w-4" /> Новая заметка
          </button>
        }
      >
        {boxNotes.length === 0 && <p className="px-3 py-4 text-[14px] text-white/40">Заметок пока нет.</p>}
        <div className="space-y-2">
          {boxNotes.map((n) => (
            <NoteCard key={n.id} note={n} open={openNote === n.id} onToggle={() => setOpenNote(openNote === n.id ? null : n.id)} />
          ))}
        </div>
      </Section>
    </Screen>
  );
}

function OutlineLink({ icon, label, count, onClick }: { icon: ReactNode; label: string; count: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[14px] text-white/65 hover:bg-white/[0.04] hover:text-white/90">
      <span className="opacity-70">{icon}</span>
      <span className="flex-1">{label}</span>
      {count > 0 && <span className="text-[12px] tabular-nums text-white/35">{count}</span>}
    </button>
  );
}

function DoneFold({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-white/40 hover:text-white/75">
        <CheckCheck className="h-4 w-4" /> {open ? "Скрыть выполненные" : `Выполнено: ${count}`}
      </button>
      {open && children}
    </div>
  );
}

/** A note as a card (title, two lines, «N ч назад»); opened, it edits in place. */
function NoteCard({ note, open, onToggle }: { note: Note; open: boolean; onToggle: () => void }) {
  const { updateNote, deleteNote } = useData();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open) {
      setTitle(note.title);
      setBody(note.body);
    }
  }, [note.title, note.body, open]);
  useEffect(() => {
    const el = bodyRef.current;
    if (open && el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [open, body]);

  if (!open) {
    return (
      <button type="button" onClick={onToggle} className="block w-full rounded-xl bg-white/[0.035] px-5 py-4 text-left transition-colors hover:bg-white/[0.055]">
        <div className="flex items-baseline gap-3">
          <span className={cn("truncate text-[15px] font-medium", note.title ? "text-white/90" : "text-white/40")}>{note.title || "Без названия"}</span>
          <span className="shrink-0 text-[12px] text-white/35">{ago(note.createdAt)}</span>
        </div>
        {note.body && <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-white/50">{note.body}</p>}
      </button>
    );
  }

  const save = (patch: Partial<Note>) => updateNote(note.id, patch);
  return (
    <div className="rounded-xl bg-white/[0.05] px-5 py-4">
      <input
        autoFocus={!note.title}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          save({ title: e.target.value });
        }}
        placeholder="Заголовок"
        className="w-full bg-transparent text-[16px] font-medium text-white/90 outline-none placeholder:text-white/30"
      />
      <textarea
        ref={bodyRef}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          save({ body: e.target.value });
        }}
        placeholder="Текст заметки"
        rows={3}
        className="mt-2 block w-full resize-none bg-transparent text-[14px] leading-6 text-white/75 outline-none placeholder:text-white/30"
      />
      <div className="mt-3 flex items-center gap-4 text-[13px]">
        <button type="button" onClick={onToggle} className="text-white/55 hover:text-white/90">
          Свернуть
        </button>
        <button type="button" onClick={() => deleteNote(note.id)} className="ml-auto text-white/35 hover:text-risk">
          Удалить
        </button>
      </div>
    </div>
  );
}
