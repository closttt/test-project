import { useMemo } from "react";
import { AlertCircle, CheckCheck, Sun } from "lucide-react";

import { localDayStr } from "@/lib/format";
import { todayTasks } from "@/lib/todayTasks";
import { useData } from "@/store/DataProvider";

import { Composer } from "./Composer";
import { longDate, plural } from "./model";
import { Progress, Section } from "./Section";
import { TaskItem } from "./TaskItem";
import { Screen } from "./Screen";

/**
 * Главный экран: everything that stands on today, across all boxes — overdue first, then today,
 * then what's already closed (folded). Each task says which box it's from. One input below:
 * a task written here is due today.
 */
export default function TodayScreen() {
  const { tasks } = useData();
  const today = localDayStr();
  const list = useMemo(() => todayTasks(tasks, today), [tasks, today]);
  const overdue = list.filter((t) => !t.done && !!t.dueDate && t.dueDate < today);
  const current = list.filter((t) => !t.done && !overdue.includes(t));
  const closed = list.filter((t) => t.done);

  return (
    <Screen
      title="Сегодня"
      subtitle={longDate()}
      composer={<Composer dueToday placeholder="Что сделать сегодня?" />}
    >
      {overdue.length > 0 && (
        <Section icon={<AlertCircle className="h-[18px] w-[18px] text-risk" />} title="Просрочено" extra={plural(overdue.length, "задача", "задачи", "задач")}>
          {overdue.map((t) => (
            <TaskItem key={t.id} task={t} showBox />
          ))}
        </Section>
      )}

      <Section icon={<Sun className="h-[18px] w-[18px]" />} title="На сегодня" extra={<Progress done={closed.length} total={list.length} />}>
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
    </Screen>
  );
}
