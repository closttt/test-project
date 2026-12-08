import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowUp, CheckCheck, ChevronDown, Library, Link2, Pencil, Plus, Search, Send, Trash2 } from "lucide-react";

import {
  ConfirmDialog,
  KnStyles,
  LibraryEditor,
  LibraryView,
  LinkEditor,
  NameDialog,
  NoteDialog,
  clean,
  dateLabel,
  libStats,
  matchLib,
  matchLink,
  toggleSeen,
  useKnowledge,
  type Knowledge,
  type LibraryItem,
  type LinkSection,
  type SavedLink,
} from "@/design-lab/screens/knowledge/craft/_parts";
import { useTelegramInbox } from "@/design-lab/screens/knowledge/craft/_telegram";
import { linksOfSection } from "@/lib/knowledgeLinks";
import {
  LIBRARY_TOPICS,
  LIBRARY_TOPIC_ORDER,
  LIBRARY_TYPES,
  LIBRARY_TYPE_ORDER,
  newDraft,
  topicOf,
  type LibraryDraft,
  type LibraryTopic,
  type LibraryType,
} from "@/lib/library";
import { cn } from "@/lib/utils";

import { Chip, Cover, IconAct, Seg, SeenCheck, SiteIcon, Thumb } from "./KnowledgeParts";
import { KnowledgeVault } from "./KnowledgeVault";
import { plural } from "./model";
import { Screen } from "./Screen";
import { Section } from "./Section";

/**
 * База знаний of the simplified app, built in the v2 look (the classic /knowledge stays as it
 * was). Same data and actions as the classic screen (`useKnowledge`, the Telegram inbox) and the
 * same dialogs (material, note, link, section); the overview itself is v2's:
 *   - two stat cards: изучено N из M (Хочу · В процессе · Готово) and Пополнение over 8 weeks;
 *   - Очередь чтения — Хочу / В процессе / Просмотренные (filtered by type and topic), covers;
 *   - Конспекты (folders + notes), Закрытые, Полка ссылок with its sections;
 *   - the bottom input pastes a link into the reading queue.
 * Deep links kept: location.state { tab, openLibraryId } (palette, dashboard) and
 * ?url=&text=&title= (the phone's Share Target) — consumed once, then cleared.
 */

type QueueTab = "want" | "doing" | "done";
/** «Просмотренные» filters: type and topic; null = all, "none" = topic not set yet. */
type SeenFilter = { type: LibraryType | null; topic: LibraryTopic | "none" | null };
type NavState = { tab?: "notes" | "library" | "links"; openLibraryId?: string };

const SECTION_ID = { library: "kb-queue", notes: "kb-notes", links: "kb-links" } as const;
const QUEUE_PREVIEW = 6;
const CLOSED_PREVIEW = 8;

const byType = (f: SeenFilter) => (i: LibraryItem) => !f.type || i.type === f.type;
const byTopic = (f: SeenFilter) => (i: LibraryItem) => !f.topic || (topicOf(i) ?? "none") === f.topic;

/** One tab of the queue; «Просмотренные» are filtered and go freshest-closed first. */
function queueOf(items: LibraryItem[], tab: QueueTab, f: SeenFilter) {
  const list = items.filter((i) => i.status === tab);
  if (tab !== "done") return list;
  return list.filter(byType(f)).filter(byTopic(f)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function weekly(dates: string[], weeks = 8) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
  const out = Array.from({ length: weeks }, (_, i) => {
    const from = start - (weeks - 1 - i) * 7 * 86400000;
    const d = new Date(from);
    return { from, label: `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`, value: 0 };
  });
  for (const iso of dates) {
    const t = new Date(iso).getTime();
    const b = out.find((x) => t >= x.from && t < x.from + 7 * 86400000);
    if (b) b.value += 1;
  }
  return out;
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
/** «12 записей» → «записей»: the number is shown separately, bigger. */
const word = (n: number, one: string, few: string, many: string) => plural(n, one, few, many).replace(/^\d+ /, "");

export default function KnowledgeScreen() {
  const k = useKnowledge();
  const tg = useTelegramInbox(k);
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [queueTab, setQueueTab] = useState<QueueTab>("want");
  const [seenFilter, setSeenFilter] = useState<SeenFilter>({ type: null, topic: null });
  const [folder, setFolder] = useState<string | null>(null);
  /** The open material and the list it was opened from (← → flip through that list). */
  const [openCtx, setOpenCtx] = useState<{ id: string; ids: string[] } | null>(null);
  const openItem = (i: LibraryItem, list: LibraryItem[]) => setOpenCtx({ id: i.id, ids: list.map((x) => x.id) });
  const [draft, setDraft] = useState<LibraryDraft | null>(null);
  const [openNote, setOpenNote] = useState<{ id: string; fresh?: boolean } | null>(null);
  const q = query.trim().toLowerCase();

  // One-shot deep links (palette / dashboard / Share Target), then cleared so back/forward doesn't replay them.
  const consumed = useRef(false);
  useEffect(() => {
    if (consumed.current) return;
    consumed.current = true;
    const st = (location.state ?? {}) as NavState;
    const sp = new URLSearchParams(location.search);
    const isShare = ["url", "text", "title"].some((x) => sp.has(x));
    if (isShare) {
      // Android puts the link into `text`, iOS into `url` — look in both.
      const d = newDraft([sp.get("url"), sp.get("text")].filter(Boolean).join(" "));
      const title = sp.get("title")?.trim();
      if (title && !d.url) d.title = title;
      setDraft(d);
    }
    if (st.openLibraryId) setOpenCtx({ id: st.openLibraryId, ids: [st.openLibraryId] });
    const target = st.tab ? SECTION_ID[st.tab] : undefined;
    if (target) requestAnimationFrame(() => scrollTo(target));
    if (isShare || st.tab || st.openLibraryId) navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = k.lib.items;
  const stats = libStats(items);
  const lib = items.filter((i) => matchLib(i, q));
  const queue = queueOf(lib, queueTab, seenFilter);
  const closed = lib.filter((i) => i.status === "done").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const pace = useMemo(
    () => weekly([...items.map((i) => i.createdAt), ...k.vault.notes.map((n) => n.createdAt), ...k.links.shelf.links.map((l) => l.createdAt)]),
    [items, k.vault.notes, k.links.shelf.links]
  );

  const opened = openCtx ? items.find((i) => i.id === openCtx.id) : undefined;
  const seq = openCtx ? openCtx.ids.filter((id) => items.some((i) => i.id === id)) : [];
  const at = opened ? seq.indexOf(opened.id) : -1;
  const nav =
    opened && openCtx && seq.length > 1 && at >= 0
      ? {
          label: `${at + 1} / ${seq.length}`,
          onPrev: at > 0 ? () => setOpenCtx({ ...openCtx, id: seq[at - 1] }) : undefined,
          onNext: at < seq.length - 1 ? () => setOpenCtx({ ...openCtx, id: seq[at + 1] }) : undefined,
        }
      : undefined;
  const newNote = () => setOpenNote({ id: k.vault.create("note", folder, "", { draft: true }).id, fresh: true });

  return (
    <Screen
      title="База знаний"
      subtitle={`${plural(items.length, "материал", "материала", "материалов")} · ${plural(k.vault.notes.length, "заметка", "заметки", "заметок")} · ${plural(k.links.shelf.links.length, "ссылка", "ссылки", "ссылок")}`}
      right={
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-1.5 text-white/45 focus-within:text-white/80">
            <Search className="h-4 w-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              placeholder="Поиск в базе знаний"
              className="w-40 bg-transparent text-[13px] text-white/85 outline-none placeholder:text-white/35"
            />
          </label>
          <button type="button" onClick={newNote} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[13px] text-white/85 hover:bg-white/[0.1]">
            <Plus className="h-4 w-4" /> Новая заметка
          </button>
        </div>
      }
      composer={<LinkInput composer placeholder="Вставьте ссылку — ляжет в очередь чтения" label="Добавить в очередь" onSubmit={(v) => k.lib.quickAdd(v) > 0} />}
    >
      <KnStyles />

      <div className="grid gap-3 sm:grid-cols-2">
        <ProgressCard want={stats.want} doing={stats.doing} done={stats.done} />
        <PaceCard pace={pace} />
      </div>

      <QueueSection
        k={k}
        tab={queueTab}
        setTab={setQueueTab}
        stats={stats}
        lib={lib}
        queue={queue}
        filter={seenFilter}
        setFilter={setSeenFilter}
        searching={!!q}
        telegram={tg}
        onOpen={(i) => openItem(i, queue)}
      />

      <KnowledgeVault id={SECTION_ID.notes} k={k} folder={folder} setFolder={setFolder} globalQuery={q} onOpenNote={(id, fresh) => setOpenNote({ id, fresh })} />

      <ClosedSection k={k} closed={closed} searching={!!q} onOpen={(i) => openItem(i, closed)} />

      <ShelfSection k={k} q={q} />

      {opened && <LibraryView key={opened.id} k={k} item={opened} nav={nav} onClose={() => setOpenCtx(null)} />}
      {draft && <LibraryEditor k={k} draft={draft} onClose={() => setDraft(null)} />}
      {openNote && (
        <NoteDialog
          key={openNote.id}
          k={k}
          noteId={openNote.id}
          fresh={openNote.fresh}
          onClose={() => setOpenNote(null)}
          onOpen={(id) => setOpenNote({ id })}
          onFolder={(id) => {
            setFolder(id);
            scrollTo(SECTION_ID.notes);
          }}
        />
      )}
    </Screen>
  );
}

// ── Top: progress and pace ─────────────────────────────────────────────────────────────────────

function ProgressCard({ want, doing, done }: { want: number; doing: number; done: number }) {
  const total = want + doing + done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const part = (n: number) => `${(n / Math.max(1, total)) * 100}%`;
  return (
    <div className="rounded-2xl bg-white/[0.03] px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-white/45">Изучено</span>
        <span className="text-[12px] tabular-nums text-white/35">{pct}%</span>
      </div>
      <div className="mt-1 text-[22px] font-semibold tabular-nums tracking-[-0.01em] text-white">
        {done} <span className="text-[15px] font-normal text-white/40">из {total}</span>
      </div>
      <div className="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-white/[0.06]">
        {done > 0 && <span className="rounded-full bg-brand" style={{ width: part(done) }} title={`Готово ${done}`} />}
        {doing > 0 && <span className="rounded-full bg-white/45" style={{ width: part(doing) }} title={`В процессе ${doing}`} />}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-white/45">
        <Legend dot="bg-white/15">Хочу {want}</Legend>
        <Legend dot="bg-white/45">В процессе {doing}</Legend>
        <Legend dot="bg-brand">Готово {done}</Legend>
      </div>
    </div>
  );
}

function Legend({ dot, children }: { dot: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {children}
    </span>
  );
}

/** Пополнение: materials, notes and links added per week, the last 8 weeks; the big number is the last 4. */
function PaceCard({ pace }: { pace: { label: string; value: number }[] }) {
  const month = pace.slice(-4).reduce((s, d) => s + d.value, 0);
  const max = Math.max(1, ...pace.map((d) => d.value));
  return (
    <div className="rounded-2xl bg-white/[0.03] px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-white/45">Пополнение</span>
        <span className="text-[12px] text-white/35">8 недель</span>
      </div>
      <div className="mt-1 text-[22px] font-semibold tabular-nums tracking-[-0.01em] text-white">
        {month} <span className="text-[15px] font-normal text-white/40">{word(month, "запись", "записи", "записей")} за 4 недели</span>
      </div>
      <div className="mt-3 flex h-8 items-end gap-1.5" aria-label="Записи по неделям">
        {pace.map((d, i) => (
          <div key={d.label} className="flex h-full flex-1 items-end" title={`${d.label}: ${d.value}`}>
            <span
              className={cn("w-full rounded-sm", d.value ? (i === pace.length - 1 ? "bg-brand" : "bg-brand/55") : "bg-white/[0.06]")}
              style={{ height: d.value ? `${Math.max(15, (d.value / max) * 100)}%` : "0.25rem" }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/30">
        <span>{pace[0]?.label}</span>
        <span>{pace[pace.length - 1]?.label}</span>
      </div>
    </div>
  );
}

// ── Очередь чтения ─────────────────────────────────────────────────────────────────────────────

function QueueSection({
  k,
  tab,
  setTab,
  stats,
  lib,
  queue,
  filter,
  setFilter,
  searching,
  telegram,
  onOpen,
}: {
  k: Knowledge;
  tab: QueueTab;
  setTab: (t: QueueTab) => void;
  stats: { want: number; doing: number; done: number };
  lib: LibraryItem[];
  queue: LibraryItem[];
  filter: SeenFilter;
  setFilter: (f: SeenFilter) => void;
  searching: boolean;
  telegram: { count: number; takeAll: () => void };
  onOpen: (i: LibraryItem) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? queue : queue.slice(0, QUEUE_PREVIEW);
  const filtered = tab === "done" && !!(filter.type || filter.topic);
  const seen = lib.filter((i) => i.status === "done");
  const showFilters = tab === "done" && !k.lib.loading && seen.length > 0;
  return (
    <Section
      id={SECTION_ID.library}
      icon={<Library className="h-[18px] w-[18px]" />}
      title="Очередь чтения"
      extra={plural(queue.length, "материал", "материала", "материалов")}
      action={
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { id: "want", label: "Хочу", count: stats.want },
            { id: "doing", label: "В процессе", count: stats.doing },
            { id: "done", label: "Просмотренные", count: stats.done },
          ]}
        />
      }
    >
      {(telegram.count > 0 || showFilters) && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 px-1">
          {telegram.count > 0 && (
            <Chip icon={<Send className="h-3.5 w-3.5" />} count={telegram.count} onClick={telegram.takeAll}>
              Из Telegram
            </Chip>
          )}
          {telegram.count > 0 && showFilters && <span className="mx-1 h-4 w-px bg-white/[0.1]" />}
          {showFilters && <SeenFilters seen={seen} f={filter} setF={setFilter} />}
        </div>
      )}
      {k.lib.loading ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-1 pb-1 sm:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <div key={n} className="aspect-[16/10] animate-pulse rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      ) : queue.length === 0 ? (
        <p className="px-3 py-6 text-center text-[14px] text-white/40">{searching || filtered ? "Ничего не нашлось" : "Пусто"}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-1 pb-1 sm:grid-cols-3">
            {shown.map((i) => (
              <QueueCard key={i.id} k={k} i={i} onOpen={() => onOpen(i)} />
            ))}
          </div>
          {queue.length > QUEUE_PREVIEW && <MoreToggle open={all} count={queue.length} onClick={() => setAll((v) => !v)} />}
        </>
      )}
    </Section>
  );
}

function QueueCard({ k, i, onOpen }: { k: Knowledge; i: LibraryItem; onOpen: () => void }) {
  const topic = topicOf(i);
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen()}
      className="group flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl outline-none"
    >
      <div className="relative transition-opacity group-hover:opacity-90">
        <Cover item={i} loading={k.lib.pending.has(i.id)} />
        <span className="absolute left-2 top-2">
          <SeenCheck item={i} onToggle={() => toggleSeen(k.lib, i)} onImage />
        </span>
        {i.status === "doing" && <span className="absolute bottom-2 left-2 rounded-full bg-brand px-2 py-0.5 text-[11px] font-medium text-brand-foreground">В процессе</span>}
      </div>
      <div className="min-w-0 px-0.5">
        <div className="line-clamp-2 text-[14px] leading-5 text-white/85 group-hover:text-white">{clean(i.title) || i.domain}</div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-white/40">
          {i.domain && <SiteIcon domain={i.domain} size="h-3.5 w-3.5" />}
          <span className="min-w-0 flex-1 truncate">{i.author ?? i.domain ?? LIBRARY_TYPES[i.type].label}</span>
          {topic && <span className="shrink-0 rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-white/55">{LIBRARY_TOPICS[topic].label}</span>}
        </div>
      </div>
    </article>
  );
}

/** Type chips, then topic chips — each counted within the other's choice; a second click clears. */
function SeenFilters({ seen, f, setF }: { seen: LibraryItem[]; f: SeenFilter; setF: (f: SeenFilter) => void }) {
  const ofTopic = seen.filter(byTopic(f));
  const ofType = seen.filter(byType(f));
  const types = LIBRARY_TYPE_ORDER.map((t) => ({ t, n: ofTopic.filter((i) => i.type === t).length })).filter((x) => x.n > 0 || f.type === x.t);
  const topics = [...LIBRARY_TOPIC_ORDER, "none" as const]
    .map((t) => ({ t, n: ofType.filter((i) => (topicOf(i) ?? "none") === t).length }))
    .filter((x) => x.n > 0 || f.topic === x.t);
  return (
    <>
      {types.map(({ t, n }) => (
        <Chip key={t} on={f.type === t} count={n} onClick={() => setF({ ...f, type: f.type === t ? null : t })}>
          {LIBRARY_TYPES[t].plural}
        </Chip>
      ))}
      {types.length > 0 && topics.length > 0 && <span className="mx-1 h-4 w-px bg-white/[0.1]" />}
      {topics.map(({ t, n }) => (
        <Chip key={t} on={f.topic === t} count={n} onClick={() => setF({ ...f, topic: f.topic === t ? null : t })}>
          {t === "none" ? "Без темы" : LIBRARY_TOPICS[t].label}
        </Chip>
      ))}
    </>
  );
}

function MoreToggle({ open, count, onClick }: { open: boolean; count: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 flex items-center gap-1.5 px-2 py-1.5 text-[13px] text-white/45 hover:text-white/80">
      <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      {open ? "Свернуть" : `Показать все · ${count}`}
    </button>
  );
}

// ── Закрытые ───────────────────────────────────────────────────────────────────────────────────

function ClosedSection({ k, closed, searching, onOpen }: { k: Knowledge; closed: LibraryItem[]; searching: boolean; onOpen: (i: LibraryItem) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? closed : closed.slice(0, CLOSED_PREVIEW);
  return (
    <Section id="kb-done" icon={<CheckCheck className="h-[18px] w-[18px]" />} title="Закрытые" extra={plural(closed.length, "материал", "материала", "материалов")}>
      {closed.length === 0 ? (
        <p className="px-3 py-4 text-[14px] text-white/40">{searching ? "Ничего не нашлось" : "Пока пусто"}</p>
      ) : (
        <>
          {shown.map((i) => (
            <div
              key={i.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(i)}
              onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen(i)}
              className="group flex cursor-pointer items-center gap-3 border-b border-dashed border-white/[0.06] px-2 py-2 outline-none transition-colors last:border-0 hover:bg-white/[0.03]"
            >
              <SeenCheck item={i} onToggle={() => toggleSeen(k.lib, i)} />
              <Thumb item={i} />
              <span className="min-w-0 flex-1 truncate text-[14px] text-white/70">{clean(i.title) || i.domain}</span>
              <span className="shrink-0 text-[12px] text-white/35 group-hover:hidden">{dateLabel(i.updatedAt)}</span>
              <span className="-my-1 hidden shrink-0 group-hover:inline-flex">
                <IconAct small danger label="Удалить" onClick={() => k.lib.remove(i)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </IconAct>
              </span>
            </div>
          ))}
          {closed.length > CLOSED_PREVIEW && <MoreToggle open={all} count={closed.length} onClick={() => setAll((v) => !v)} />}
        </>
      )}
    </Section>
  );
}

// ── Полка ссылок ───────────────────────────────────────────────────────────────────────────────

function ShelfSection({ k, q }: { k: Knowledge; q: string }) {
  const [section, setSection] = useState<string | null>(null);
  const [editLink, setEditLink] = useState<SavedLink | null>(null);
  const [sectionDlg, setSectionDlg] = useState<{ edit?: LinkSection } | null>(null);
  const [sectionDel, setSectionDel] = useState<LinkSection | null>(null);
  const { links } = k.links.shelf;
  const sectionName = section ? (k.links.sections.find((x) => x.id === section)?.name ?? "секцию") : null;

  const rows = [{ id: null as string | null, name: "Без секции" }, ...k.links.sections]
    .map((s) => ({ s, ls: linksOfSection(links, s.id).filter((l) => matchLink(l, q)) }))
    .filter(({ s, ls }) => s.id !== null || ls.length > 0);

  return (
    <Section
      id={SECTION_ID.links}
      icon={<Link2 className="h-[18px] w-[18px]" />}
      title="Полка ссылок"
      extra={`${links.length} в ${plural(k.links.sections.length, "секции", "секциях", "секциях")}`}
      action={
        <button type="button" onClick={() => setSectionDlg({})} className="inline-flex items-center gap-1 text-[13px] text-white/55 hover:text-white/90">
          <Plus className="h-4 w-4" /> Секция
        </button>
      }
    >
      <div className="mb-2">
        <LinkInput
          placeholder={sectionName ? `Ссылка в «${sectionName}»` : "Ссылка на полку"}
          label="Добавить на полку"
          onSubmit={(v) => {
            const n = k.links.add(v, { sectionId: section });
            if (!n) k.toast("Ссылок не найдено — нужен адрес с http(s)://");
            else k.toast(n === 1 ? "Ссылка добавлена" : `Добавлено ссылок: ${n}`);
            return n > 0;
          }}
        />
      </div>
      {rows.length === 0 && <p className="px-3 py-4 text-[14px] text-white/40">{q ? "Ничего не нашлось" : "Полка пуста."}</p>}
      {rows.map(({ s, ls }) => {
        const on = section === s.id && s.id !== null;
        const real = s.id ? k.links.sections.find((x) => x.id === s.id) : undefined;
        return (
          <div key={s.id ?? "none"} className="border-b border-dashed border-white/[0.06] last:border-0">
            <div className={cn("group flex items-center rounded-lg pr-1 transition-colors", on ? "bg-white/[0.05]" : "hover:bg-white/[0.03]")}>
              <button type="button" onClick={() => setSection(on ? null : s.id)} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-2 text-left">
                {ls[0] ? (
                  <SiteIcon domain={ls[0].domain} size="h-7 w-7" />
                ) : (
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-white/[0.05] text-white/35">
                    <Link2 className="h-3.5 w-3.5" />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-[15px] text-white/90">{s.name}</span>
                <span className={cn("text-[12px] tabular-nums text-white/35", real && "group-hover:hidden")}>{ls.length}</span>
              </button>
              {real && (
                <span className="hidden shrink-0 items-center group-hover:flex">
                  <IconAct small label="Переименовать секцию" onClick={() => setSectionDlg({ edit: real })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </IconAct>
                  <IconAct small danger label="Удалить секцию" onClick={() => setSectionDel(real)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconAct>
                </span>
              )}
              <button
                type="button"
                aria-label={on ? "Свернуть" : "Развернуть"}
                onClick={() => setSection(on ? null : s.id)}
                className="grid h-9 w-8 shrink-0 place-items-center text-white/35 hover:text-white/80"
              >
                <ChevronDown className={cn("h-4 w-4 transition-transform", on && "rotate-180")} />
              </button>
            </div>
            {on && (
              <div className="pb-2 pl-10 pr-1 pt-1">
                {ls.length === 0 ? (
                  <p className="py-1.5 text-[13px] text-white/35">Пусто</p>
                ) : (
                  ls.map((l) => (
                    <div key={l.id} className="group flex items-center gap-1 rounded-lg pr-1 transition-colors hover:bg-white/[0.04]">
                      <a href={l.url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5">
                        <SiteIcon domain={l.domain} size="h-5 w-5" />
                        <span className="min-w-0 flex-1 truncate text-[14px] text-white/75">{l.title || l.domain}</span>
                        <span className="max-w-[8rem] shrink-0 truncate text-[12px] text-white/35 group-hover:hidden">{l.domain}</span>
                      </a>
                      <span className="hidden shrink-0 items-center group-hover:flex">
                        <IconAct small label="Изменить ссылку" onClick={() => setEditLink(l)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </IconAct>
                        <IconAct small danger label="Удалить ссылку" onClick={() => k.links.remove(l.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </IconAct>
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        );
      })}

      {editLink && <LinkEditor k={k} link={editLink} onClose={() => setEditLink(null)} />}
      {sectionDlg && (
        <NameDialog
          title={sectionDlg.edit ? "Секция" : "Новая секция"}
          initial={sectionDlg.edit?.name}
          placeholder="Название секции"
          onClose={() => setSectionDlg(null)}
          onSave={(name) => (sectionDlg.edit ? k.links.renameSection(sectionDlg.edit.id, name) : k.links.addSection(name))}
        />
      )}
      {sectionDel && (
        <ConfirmDialog
          title={`Удалить секцию «${sectionDel.name}»?`}
          text="Ссылки из неё останутся на полке — в «Без секции»."
          onConfirm={() => {
            if (section === sectionDel.id) setSection(null);
            k.links.removeSection(sectionDel.id);
          }}
          onClose={() => setSectionDel(null)}
        />
      )}
    </Section>
  );
}

// ── Link input ─────────────────────────────────────────────────────────────────────────────────

/**
 * Paste-a-link field. `composer` is the bottom input of the screen (the v2 composer's look);
 * otherwise a quiet row inside a section. A pasted http(s) link is added right away.
 */
function LinkInput({ placeholder, label, onSubmit, composer }: { placeholder: string; label: string; onSubmit: (v: string) => boolean | void; composer?: boolean }) {
  const [v, setV] = useState("");
  const go = (raw: string) => {
    if (!raw.trim()) return;
    if (onSubmit(raw) !== false) setV("");
  };
  const ready = !!v.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go(v);
      }}
      className={cn(
        "flex items-center gap-3",
        composer ? "rounded-2xl border border-white/[0.09] bg-[#18181b] py-2.5 pl-4 pr-2.5 focus-within:border-white/[0.16]" : "rounded-xl bg-white/[0.04] px-4 py-2"
      )}
    >
      <Link2 className="h-4 w-4 shrink-0 text-white/40" />
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          if (/https?:\/\//i.test(text)) {
            e.preventDefault();
            go(`${v} ${text}`);
          }
        }}
        placeholder={placeholder}
        className={cn("min-w-0 flex-1 bg-transparent text-white/90 outline-none placeholder:text-white/35", composer ? "text-[15px]" : "text-[14px]")}
      />
      {composer ? (
        <button
          type="submit"
          aria-label={label}
          title={label}
          disabled={!ready}
          className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors", ready ? "bg-brand text-brand-foreground hover:opacity-90" : "bg-white/[0.08] text-white/35")}
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      ) : (
        <button type="submit" aria-label={label} title={label} className="text-white/45 hover:text-white/90">
          <Plus className="h-5 w-5" />
        </button>
      )}
    </form>
  );
}
