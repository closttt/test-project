import { useRef, useState, type ReactNode } from "react";
import { ChevronRight, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, NotebookPen, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";

import { dateLabel, folderPath, noteCount, noteTitle, type Knowledge } from "@/design-lab/screens/knowledge/craft/_parts";
import { VaultOverlays, useVaultTree, type VaultTree } from "@/design-lab/screens/knowledge/craft/_vault";
import { childrenOf, snippet, type NoteEntry } from "@/lib/knowledgeNotes";
import { cn } from "@/lib/utils";

import { IconAct } from "./KnowledgeParts";
import { plural } from "./model";
import { Section } from "./Section";

/**
 * «Конспекты» of База знаний in the v2 look: one Section — folder tree with its own search on the
 * left, the chosen folder's sub-folders and notes on the right. Behaviour (nested folders, rename
 * on double click, drag a note or folder onto a folder, import from Obsidian, delete with
 * «Вернуть») is the classic vault's, shared through `useVaultTree`; only the look is v2's.
 */
export function KnowledgeVault({
  id,
  k,
  folder,
  setFolder,
  globalQuery,
  onOpenNote,
}: {
  id: string;
  k: Knowledge;
  folder: string | null;
  setFolder: (id: string | null) => void;
  globalQuery: string;
  onOpenNote: (id: string, fresh?: boolean) => void;
}) {
  const m = useVaultTree({ k, folder, setFolder, globalQuery, onOpenNote });
  const { q, list, subfolders, current, chain, total } = m;

  return (
    <Section
      id={id}
      icon={<NotebookPen className="h-[18px] w-[18px]" />}
      title="Конспекты"
      extra={`${plural(total, "заметка", "заметки", "заметок")} · ${plural(k.vault.folders.length, "папка", "папки", "папок")}`}
      action={
        <div className="flex items-center gap-1">
          <div ref={m.importRef} className="relative">
            <IconAct label="Импорт из Obsidian" onClick={() => m.setImportOpen(!m.importOpen)}>
              <Upload className="h-4 w-4" />
            </IconAct>
            {m.importOpen && (
              <div className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-white/[0.09] bg-[#18181b] p-1 text-[13px]">
                <MenuItem
                  icon={<FolderOpen className="h-4 w-4" />}
                  onClick={() => {
                    m.setImportOpen(false);
                    m.folderInput.current?.click();
                  }}
                >
                  Папку Obsidian
                </MenuItem>
                <MenuItem
                  icon={<FileText className="h-4 w-4" />}
                  onClick={() => {
                    m.setImportOpen(false);
                    m.filesInput.current?.click();
                  }}
                >
                  Файлы .md
                </MenuItem>
              </div>
            )}
          </div>
          <IconAct label={current ? "Папка внутри выбранной" : "Новая папка"} onClick={() => m.setNewFolder(true)}>
            <FolderPlus className="h-4 w-4" />
          </IconAct>
          <button type="button" onClick={() => m.newNote()} className="ml-1 inline-flex items-center gap-1 text-[13px] text-white/55 hover:text-white/90">
            <Plus className="h-4 w-4" /> Заметка
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 sm:min-h-[16rem] sm:max-h-[30rem] sm:flex-row sm:gap-0">
        {/* Tree */}
        <div className="flex min-h-0 shrink-0 flex-col sm:w-52 sm:border-r sm:border-dashed sm:border-white/[0.08] sm:pr-2">
          <label className="flex shrink-0 items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-1.5 text-white/45 focus-within:text-white/80">
            <Search className="h-4 w-4 shrink-0" />
            <input
              value={m.query}
              onChange={(e) => m.setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && m.setQuery("")}
              placeholder="Поиск в конспектах"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-white/85 outline-none placeholder:text-white/35"
            />
            {m.query && (
              <button type="button" aria-label="Очистить поиск" onClick={() => m.setQuery("")} className="text-white/40 hover:text-white/80">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          <div className="kn-scroll mt-2 max-h-56 min-h-0 flex-1 overflow-y-auto sm:max-h-none">
            <div
              {...m.dropProps(null)}
              onClick={() => m.pick(null)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] transition-colors",
                m.rootOn || m.dropTarget === "root" ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.04] hover:text-white/90"
              )}
            >
              <NotebookPen className={cn("h-4 w-4 shrink-0", m.rootOn ? "text-brand" : "text-white/45")} />
              <span className="min-w-0 flex-1 truncate">Все заметки</span>
              <span className="text-[12px] tabular-nums text-white/35">{total}</span>
            </div>
            {k.vault.loading ? (
              <div className="flex flex-col gap-2 px-2 pt-3">
                {[70, 55, 80, 45].map((w, i) => (
                  <div key={i} className="h-3 animate-pulse rounded bg-white/[0.05]" style={{ width: `${w}%` }} />
                ))}
              </div>
            ) : (
              <ul>{m.roots.map((e) => treeRow(m, e, 0))}</ul>
            )}
          </div>
        </div>

        {/* Folder contents / search results */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col sm:pl-3">
          <div className="flex shrink-0 items-baseline gap-3 px-2 pb-2 pt-1">
            <span className="min-w-0 truncate text-[14px] font-medium text-white/90">{q ? `Найдено: ${list.length}` : current ? noteTitle(current) : "Все заметки"}</span>
            {!q && chain.length > 0 && <span className="min-w-0 truncate text-[12px] text-white/35">{chain.map((f) => noteTitle(f)).join(" / ")}</span>}
          </div>
          <div className="kn-scroll max-h-[30rem] min-h-0 flex-1 overflow-y-auto sm:max-h-none">
            {subfolders.map((f) => (
              <div
                key={f.id}
                role="button"
                tabIndex={0}
                draggable
                {...m.dragSource(f.id)}
                {...m.dropProps(f.id)}
                onClick={() => setFolder(f.id)}
                onKeyDown={(e) => e.key === "Enter" && setFolder(f.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 outline-none transition-colors",
                  m.dropTarget === f.id ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"
                )}
              >
                <Folder className="h-4 w-4 shrink-0 text-white/45" />
                <span className="min-w-0 flex-1 truncate text-[15px] text-white/90">{noteTitle(f)}</span>
                <span className="text-[12px] tabular-nums text-white/35">{noteCount(m.entries, f.id)}</span>
              </div>
            ))}
            {list.map((n) => (
              <div key={n.id} {...m.dragSource(n.id)}>
                <NoteRow k={k} n={n} q={q} showPath={!folder || !!q} onOpen={() => onOpenNote(n.id)} onDelete={() => m.askDelete(n)} />
              </div>
            ))}
            {!k.vault.loading && list.length === 0 && subfolders.length === 0 && (
              <p className="px-3 py-10 text-center text-[14px] text-white/40">{q ? "Ничего не нашлось" : current ? "В этой папке пока пусто" : "Заметок пока нет"}</p>
            )}
          </div>
        </div>
      </div>
      <VaultOverlays m={m} />
    </Section>
  );
}

// A plain render function (not a component): rows keep their DOM across re-renders, so a drag in
// progress or an open rename survives state updates.
function treeRow(m: VaultTree, e: NoteEntry, depth: number): ReactNode {
  const open = m.expanded.has(e.id);
  const kids = childrenOf(m.entries, e.id).filter((x) => x.kind === "folder");
  const on = m.folder === e.id && !m.q;
  const dropping = m.dropTarget === e.id;
  return (
    <li key={e.id}>
      <div
        draggable={m.renaming !== e.id}
        onDragStart={(ev) => m.treeDragStart(ev, e)}
        onDragEnd={m.dragSource(e.id).onDragEnd}
        {...m.dropProps(e.id)}
        onClick={() => m.pick(e.id)}
        onDoubleClick={() => m.setRenaming(e.id)}
        className={cn(
          "group flex cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-1 text-[14px] transition-colors",
          on || dropping ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.04] hover:text-white/90"
        )}
        style={{ paddingLeft: `${depth * 0.875 + 0.25}rem` }}
        title={noteTitle(e)}
      >
        {kids.length ? (
          <button
            type="button"
            aria-label={open ? "Свернуть" : "Развернуть"}
            onClick={(ev) => {
              ev.stopPropagation();
              m.toggle(e.id);
            }}
            className="grid h-5 w-4 shrink-0 place-items-center text-white/35 hover:text-white/80"
          >
            <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} />
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        {open && kids.length ? (
          <FolderOpen className={cn("h-4 w-4 shrink-0", on ? "text-brand" : "text-white/45")} />
        ) : (
          <Folder className={cn("h-4 w-4 shrink-0", on ? "text-brand" : "text-white/45")} />
        )}
        {m.renaming === e.id ? (
          <RenameInput initial={e.title} onDone={(title) => m.rename(e, title)} />
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate pl-1">{noteTitle(e)}</span>
            <span className="shrink-0 pr-1.5 text-[12px] tabular-nums text-white/35 group-hover:hidden">{noteCount(m.entries, e.id)}</span>
            <span className="hidden shrink-0 items-center group-hover:flex">
              <IconAct small label="Новая заметка в папке" onClick={() => m.newNote(e.id)}>
                <FilePlus2 className="h-3.5 w-3.5" />
              </IconAct>
              <IconAct small label="Переименовать" onClick={() => m.setRenaming(e.id)}>
                <Pencil className="h-3.5 w-3.5" />
              </IconAct>
              <IconAct small danger label="Удалить папку" onClick={() => m.askDelete(e)}>
                <Trash2 className="h-3.5 w-3.5" />
              </IconAct>
            </span>
          </>
        )}
      </div>
      {open && kids.length > 0 && <ul>{kids.map((c) => treeRow(m, c, depth + 1))}</ul>}
    </li>
  );
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v === null ? null : v.trim() || initial);
  };
  return (
    <input
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(value);
        if (e.key === "Escape") {
          e.stopPropagation();
          finish(null);
        }
      }}
      onClick={(e) => e.stopPropagation()}
      className="min-w-0 flex-1 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[14px] text-white/90 outline-none"
    />
  );
}

function MenuItem({ icon, onClick, children }: { icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-white/75 hover:bg-white/[0.06] hover:text-white">
      <span className="text-white/45">{icon}</span>
      {children}
    </button>
  );
}

/** Marks the search hit inside a note's title / snippet. */
function Hit({ text, q }: { text: string; q?: string }) {
  const needle = (q ?? "").trim();
  if (!needle) return <>{text}</>;
  const parts = text.split(new RegExp(`(${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === needle.toLowerCase() ? (
          <mark key={i} className="rounded-sm bg-brand/25 text-white">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

/** One note: title, a line of text, its folder; date on the right, trash on hover. Drag it onto a folder to move. */
function NoteRow({ k, n, q, showPath, onOpen, onDelete }: { k: Knowledge; n: NoteEntry; q?: string; showPath: boolean; onOpen: () => void; onDelete: () => void }) {
  const text = snippet(n.content, q ?? "", 140).replace(/\\([[\]\\*_#`>~-])/g, "$1");
  const path = showPath ? folderPath(k.vault.entries, n.id) : "";
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-kn-entry", n.id);
        e.dataTransfer.setData("text/plain", n.title);
      }}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen()}
      className="group flex cursor-pointer items-start gap-3 border-b border-dashed border-white/[0.06] px-2 py-2.5 outline-none transition-colors last:border-0 hover:bg-white/[0.03]"
    >
      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-white/35" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <span className={cn("min-w-0 flex-1 truncate text-[15px]", n.title ? "text-white/90" : "text-white/45")}>
            <Hit text={noteTitle(n)} q={q} />
          </span>
          <span className="shrink-0 text-[12px] text-white/35 group-hover:hidden">{dateLabel(n.updatedAt)}</span>
          <span className="-my-1 hidden shrink-0 group-hover:inline-flex">
            <IconAct small danger label="Удалить заметку" onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5" />
            </IconAct>
          </span>
        </div>
        {text && (
          <div className="mt-0.5 line-clamp-1 text-[13px] text-white/50">
            <Hit text={text} q={q} />
          </div>
        )}
        {path && <div className="mt-0.5 truncate text-[12px] text-white/35">{path}</div>}
      </div>
    </div>
  );
}
