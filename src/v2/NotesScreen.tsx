import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { useData } from "@/store/DataProvider";

import { Composer } from "./Composer";
import { NoteCard } from "./NoteCard";
import { plural } from "./model";
import { Screen } from "./Screen";

/** All notes in one column, newest first, pinned on top; each says which box it belongs to. */
export default function NotesScreen() {
  const { notes } = useData();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => !n.archivedAt && (!q || `${n.title}\n${n.body}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
  }, [notes, query]);

  return (
    <Screen
      title="Заметки"
      subtitle={plural(list.length, "заметка", "заметки", "заметок")}
      right={
        <label className="flex items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-1.5 text-white/45 focus-within:text-white/80">
          <Search className="h-4 w-4" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск" className="w-40 bg-transparent text-[13px] text-white/85 outline-none placeholder:text-white/35" />
        </label>
      }
      composer={<Composer defaultKind="note" placeholder="Новая заметка: первая строка — заголовок" />}
    >
      <div className="space-y-2">
        {list.map((n) => (
          <NoteCard key={n.id} note={n} showBox open={open === n.id} onToggle={() => setOpen(open === n.id ? null : n.id)} />
        ))}
        {list.length === 0 && <p className="px-3 py-8 text-center text-[14px] text-white/40">{query ? "Ничего не нашлось." : "Заметок пока нет."}</p>}
      </div>
    </Screen>
  );
}
