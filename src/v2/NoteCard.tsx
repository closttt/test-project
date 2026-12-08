import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import type { Note } from "@/types";

import { ago } from "./model";

/** A note as a card (title, two lines, «N ч назад»); opened, it edits in place. */
export function NoteCard({ note, open, onToggle, showBox = false }: { note: Note; open: boolean; onToggle: () => void; showBox?: boolean }) {
  const { updateNote, deleteNote, projects } = useData();
  const project = showBox && note.linkedProjectId ? projects.find((p) => p.id === note.linkedProjectId) : undefined;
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
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => e.key === "Enter" && onToggle()}
        className="block w-full cursor-pointer rounded-xl bg-white/[0.035] px-5 py-4 text-left transition-colors hover:bg-white/[0.055]"
      >
        <div className="flex items-baseline gap-3">
          <span className={cn("truncate text-[15px] font-medium", note.title ? "text-white/90" : "text-white/40")}>{note.title || "Без названия"}</span>
          <span className="shrink-0 text-[12px] text-white/35">{ago(note.createdAt)}</span>
          {project && (
            <Link to={`/v2/box/${project.id}`} onClick={(e) => e.stopPropagation()} className="ml-auto shrink-0 truncate text-[12px] text-white/40 hover:text-white/80">
              {project.name}
            </Link>
          )}
        </div>
        {note.body && <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-white/50">{note.body}</p>}
      </div>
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
