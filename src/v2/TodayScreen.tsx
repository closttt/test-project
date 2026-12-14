import { useMemo, useState } from "react";
import { AlertCircle, CheckCheck, Layers, Sun, Video } from "lucide-react";

import { AnimatedCheckbox } from "@/components/ui/animated-checkbox";
import { localDayStr } from "@/lib/format";
import { todayTasks } from "@/lib/todayTasks";
import { cn } from "@/lib/utils";
import { isSnoozed } from "@/lib/taskGrouping";
import { useData } from "@/store/DataProvider";
import type { Meeting } from "@/types";

import { Composer } from "./Composer";
import { byPriority, longDate, plural } from "./model";
import { Progress, Section } from "./Section";
import { TaskItem } from "./TaskItem";
import { Screen } from "./Screen";

/**
 * Главный экран — the whole app is «focus» now: today's meetings and today's tasks, nothing else.
 * A meeting is a task too (lib/meetingTasks.ts): it shows in «Задачи дня» with its time.
 * No day plan, no daily quota, no rhythm, no priority board, no XP. Overdue first, then the
 * day, then what's already closed (folded). One input below: a task written here is due today.
 */
const BACKLOG_CAP = 10;

export default function TodayScreen() {
  const { tasks, meetings } = useData();
  const today = localDayStr();
  const list = useMemo(() => todayTasks(tasks, today), [tasks, today]);
  const overdue = list.filter((t) => !t.done && !!t.dueDate && t.dueDate < today);
  // Meetings (they are tasks too — lib/meetingTasks.ts) lead the day, by time.
  const current = list
    .filter((t) => !t.done && !overdue.includes(t))
    .sort((a, b) => (a.meetingId ? 0 : 1) - (b.meetingId ? 0 : 1) || (a.meetingId && b.meetingId ? (a.description ?? "").localeCompare(b.description ?? "") : 0));
  const closed = list.filter((t) => t.done);
  const dayMeetings = useMemo(
    // Only meetings without a task of their own (one deleted by hand) — the rest show as tasks.
    () =>
      meetings
        .filter((m) => m.date === today && !tasks.some((t) => t.meetingId === m.id))
        .sort((a, b) => a.time.localeCompare(b.time)),
    [meetings, tasks, today]
  );

  // Under the day: tasks without a date, to pull into today (owner, 14.12.2026).
  const backlog = useMemo(
    () => tasks.filter((t) => !t.done && !t.archivedAt && !t.dueDate && !isSnoozed(t)).sort(byPriority),
    [tasks]
  );
  const [allBacklog, setAllBacklog] = useState(false);

  return (
    <Screen title="Сегодня" subtitle={longDate()} composer={<Composer dueToday placeholder="Что сделать сегодня?" />}>
      {dayMeetings.length > 0 && (
        <Section icon={<Video className="h-[18px] w-[18px]" />} title="Встречи" extra={plural(dayMeetings.length, "встреча", "встречи", "встреч")}>
          {dayMeetings.map((m) => (
            <MeetingItem key={m.id} meeting={m} />
          ))}
        </Section>
      )}

      {overdue.length > 0 && (
        <Section icon={<AlertCircle className="h-[18px] w-[18px] text-risk" />} title="Просрочено" extra={plural(overdue.length, "задача", "задачи", "задач")}>
          {overdue.map((t) => (
            <TaskItem key={t.id} task={t} showBox />
          ))}
        </Section>
      )}

      <Section icon={<Sun className="h-[18px] w-[18px]" />} title="Задачи дня" extra={list.length ? <Progress done={closed.length} total={list.length} /> : undefined}>
        {current.length === 0 ? (
          <p className="px-3 py-6 text-center text-[14px] text-white/40">
            {list.length ? "Всё на сегодня закрыто." : "На сегодня пусто — напишите задачу ниже."}
          </p>
        ) : (
          current.map((t) => <TaskItem key={t.id} task={t} showBox showDate={false} />)
        )}
      </Section>

      {closed.length > 0 && (
        <Section icon={<CheckCheck className="h-[18px] w-[18px]" />} title="Сделано сегодня" extra={closed.length} defaultOpen={false}>
          {closed.map((t) => (
            <TaskItem key={t.id} task={t} showBox showDate={false} />
          ))}
        </Section>
      )}

      {backlog.length > 0 && (
        <Section icon={<Layers className="h-[18px] w-[18px]" />} title="Бэклог" extra={`без срока · ${backlog.length}`}>
          {(allBacklog ? backlog : backlog.slice(0, BACKLOG_CAP)).map((t) => (
            <TaskItem key={t.id} task={t} showBox pullToday />
          ))}
          {backlog.length > BACKLOG_CAP && (
            <button type="button" onClick={() => setAllBacklog((v) => !v)} className="px-3 py-1.5 text-[13px] text-white/45 hover:text-white/85">
              {allBacklog ? "Свернуть" : `Ещё ${backlog.length - BACKLOG_CAP}`}
            </button>
          )}
        </Section>
      )}
    </Screen>
  );
}

/** A meeting: time, title (opens the call link), client; ticks off like a task. */
function MeetingItem({ meeting: m }: { meeting: Meeting }) {
  const { clients, toggleMeeting } = useData();
  const client = m.clientId ? clients.find((c) => c.id === m.clientId) : undefined;
  const title = (
    <span className={cn("text-[15px] leading-6", m.done ? "text-white/40 line-through decoration-white/30" : "text-white/90")}>{m.title}</span>
  );
  return (
    <div className="flex items-start gap-3 rounded-lg px-3 py-2 hover:bg-white/[0.03]">
      <div className="pt-[3px]">
        <AnimatedCheckbox checked={!!m.done} onChange={() => toggleMeeting(m.id)} label={m.title} />
      </div>
      <span className="w-12 shrink-0 pt-[2px] text-[14px] tabular-nums text-white/55">{m.time}</span>
      <div className="min-w-0 flex-1">
        {m.url ? (
          <a href={m.url} target="_blank" rel="noreferrer" className="hover:underline">
            {title}
          </a>
        ) : (
          title
        )}
      </div>
      <span className="shrink-0 pt-[2px] text-[12px] text-white/45">
        {[client?.name, `${m.durationMin} мин`].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}
