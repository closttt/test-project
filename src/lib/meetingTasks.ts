import type { AppData, Meeting, Task } from "@/types";

/**
 * Every meeting from today on is also a task (owner, 14.12.2026): it sits in «Сегодня» and on the
 * week board, gets ticked like any task and counts as one done. The meeting stays the source of
 * truth — a calendar sync that renames or moves it updates the task, one that drops it removes the
 * task unless it is already done. The task id is derived from the meeting id, so two devices
 * spawning at once end up with one task. A task deleted by hand doesn't come back: its meeting id
 * stays in `meetingSpawned`.
 */

export const meetingTaskId = (meetingId: string) => `mtg-${meetingId}`;

/** «14:00 · 30 мин» — the muted line under the title. */
export const meetingTaskNote = (m: Meeting) => `${m.time} · ${m.durationMin} мин`;

export function meetingTask(m: Meeting, createdAt: string): Task {
  return {
    id: meetingTaskId(m.id),
    title: m.title,
    description: meetingTaskNote(m),
    done: !!m.done,
    completedAt: m.done ? m.completedAt : undefined,
    important: false,
    priority: m.priority ?? 0,
    links: m.url ? [m.url] : [],
    comments: [],
    dueDate: m.date,
    recurrence: "none",
    spentMin: 0,
    tags: [],
    subtasks: [],
    attachments: [],
    meetingId: m.id,
    order: 0,
    createdAt,
  };
}

/** Returns the same object when nothing changes, so it is safe to run on every change. */
export function syncMeetingTasks(d: AppData, today: string): AppData {
  const meetings = new Map(d.meetings.map((m) => [m.id, m] as const));
  const before = d.meetingSpawned ?? [];
  const spawned = new Set(before.filter((id) => meetings.has(id)));
  const linked = new Set<string>();
  let changed = false;

  const tasks: Task[] = [];
  for (const t of d.tasks) {
    if (!t.meetingId) {
      tasks.push(t);
      continue;
    }
    const m = meetings.get(t.meetingId);
    if (!m) {
      // The meeting is gone (deleted, or dropped by the calendar): an open task goes with it,
      // a done one stays as the record of the call.
      if (t.done) tasks.push(t);
      else changed = true;
      continue;
    }
    linked.add(m.id);
    spawned.add(m.id);
    const note = meetingTaskNote(m);
    const link = m.url ?? undefined;
    if (!t.done && (t.title !== m.title || t.dueDate !== m.date || t.description !== note || t.links[0] !== link)) {
      tasks.push({ ...t, title: m.title, dueDate: m.date, description: note, links: link ? [link] : [] });
      changed = true;
    } else tasks.push(t);
  }

  const fresh: Task[] = [];
  const createdAt = new Date().toISOString();
  for (const m of d.meetings) {
    if (m.date < today || linked.has(m.id) || spawned.has(m.id)) continue;
    spawned.add(m.id);
    fresh.push(meetingTask(m, createdAt));
  }

  const keys = [...spawned];
  const sameKeys = keys.length === before.length && keys.every((k, i) => k === before[i]);
  if (!changed && fresh.length === 0 && sameKeys) return d;
  return {
    ...d,
    meetingSpawned: keys,
    tasks: fresh.length ? [...fresh, ...tasks].map((t, i) => ({ ...t, order: i })) : tasks,
  };
}
