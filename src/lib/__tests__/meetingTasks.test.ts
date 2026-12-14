import { describe, expect, it } from "vitest";

import type { AppData, Meeting } from "@/types";
import { meetingTaskId, syncMeetingTasks } from "@/lib/meetingTasks";

const TODAY = "2026-12-14";
const mtg = (id: string, over: Partial<Meeting> = {}): Meeting => ({
  id,
  title: `Созвон ${id}`,
  date: TODAY,
  time: "14:00",
  durationMin: 30,
  recurrence: "none",
  ...over,
});
const base = (meetings: Meeting[], over: Partial<AppData> = {}): AppData =>
  ({ tasks: [], meetings, ...over }) as unknown as AppData;

describe("meeting tasks", () => {
  it("gives every meeting from today on one task, and only once", () => {
    const d = syncMeetingTasks(base([mtg("a"), mtg("b", { date: "2026-12-16" }), mtg("old", { date: "2026-12-10" })]), TODAY);
    expect(d.tasks.map((t) => t.id).sort()).toEqual([meetingTaskId("a"), meetingTaskId("b")]);
    const a = d.tasks.find((t) => t.meetingId === "a")!;
    expect(a).toMatchObject({ title: "Созвон a", dueDate: TODAY, description: "14:00 · 30 мин", done: false });
    expect(syncMeetingTasks(d, TODAY)).toBe(d);
  });

  it("follows the meeting when the calendar moves or renames it", () => {
    const d = syncMeetingTasks(base([mtg("a")]), TODAY);
    const moved = syncMeetingTasks({ ...d, meetings: [mtg("a", { title: "Новый", date: "2026-12-15", time: "10:00" })] }, TODAY);
    expect(moved.tasks[0]).toMatchObject({ title: "Новый", dueDate: "2026-12-15", description: "10:00 · 30 мин" });
  });

  it("drops an open task with its meeting, keeps a done one", () => {
    const d = syncMeetingTasks(base([mtg("a"), mtg("b")]), TODAY);
    const doneB = { ...d, tasks: d.tasks.map((t) => (t.meetingId === "b" ? { ...t, done: true } : t)) };
    const gone = syncMeetingTasks({ ...doneB, meetings: [] }, TODAY);
    expect(gone.tasks.map((t) => t.meetingId)).toEqual(["b"]);
    expect(gone.meetingSpawned).toEqual([]);
  });

  it("does not bring back a task deleted by hand", () => {
    const d = syncMeetingTasks(base([mtg("a")]), TODAY);
    const deleted = { ...d, tasks: [] };
    expect(syncMeetingTasks(deleted, TODAY)).toBe(deleted);
  });

  it("leaves other tasks alone", () => {
    const own = { id: "x", title: "Своя", done: false } as never;
    const d = syncMeetingTasks(base([], { tasks: [own] }), TODAY);
    expect(d).toMatchObject({ tasks: [own] });
  });
});
