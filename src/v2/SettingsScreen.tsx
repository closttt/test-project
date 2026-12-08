import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";

import {
  GROUPS,
  Overlays,
  matchItem,
  useSettingsModel,
  visibleItems,
  type GroupId,
  type Item,
} from "@/design-lab/screens/settings/craft/_parts";
import { cn } from "@/lib/utils";

import { ClaudeMark, ClaudeSettings } from "./ClaudeSettings";
import { Screen } from "./Screen";

/**
 * Настройки of the simplified app, laid out like the rest of v2 (and Context Box): one centred
 * column, a group = a heading + one card of rows, rows split by a dashed rule — name and a line of
 * explanation on the left, the control on the right (or below, for the big integration panels).
 *
 * Only what still applies: notifications & sound, integrations (calendar, Notion, cloud, login)
 * and data. Day plan, pomodoro, client risk, look and sidebar order belong to features /v2
 * dropped; they stay in the classic settings. The settings model and its controls are shared with
 * the classic screen — only the layout is v2's.
 */
const SHOWN: GroupId[] = ["notify", "integrations", "data"];
/**
 * What the owner actually uses (08.12.2026). Dropped here: push (VAPID not set up), completion
 * effects (XP / confetti — no gamification in v2), AI assistant and Gmail (not in v2), Hermes
 * meeting invites, CSV export, templates, reset to demo data. All still live in classic settings.
 */
const KEEP = new Set(["notif", "sound", "quiet", "gcal", "notion", "cloud", "auth", "purge", "json"]);
/** Group captions for what's left (the classic ones list the dropped items too). */
const DESC: Partial<Record<GroupId, string>> = {
  notify: "Напоминания, звук и тихие часы",
  integrations: "Календарь, Notion, облако и вход",
  data: "Архив и резервная копия",
};

export default function SettingsScreen() {
  const m = useSettingsModel();
  const c = m.ctl;
  const [query, setQuery] = useState("");
  const q = query.trim();
  const sections = useMemo(
    () =>
      GROUPS.filter((g) => SHOWN.includes(g.id))
        .map((g) => ({ g, items: visibleItems(c).filter((i) => i.group === g.id && KEEP.has(i.id) && matchItem(i, q)) }))
        .filter((s) => s.items.length > 0),
    [c, q]
  );

  return (
    <Screen
      title="Настройки"
      subtitle="всё применяется сразу"
      right={
        <label className="flex items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-1.5 text-white/45 focus-within:text-white/80">
          <Search className="h-4 w-4" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск настроек"
            className="w-40 bg-transparent text-[13px] text-white/85 outline-none placeholder:text-white/35"
          />
        </label>
      }
    >
      <div className="space-y-9 pb-6">
        {(!q || /claude|клод|mcp|агент/i.test(q)) && (
          <section>
            <div className="mb-3 flex items-center gap-2.5 px-1">
              <ClaudeMark size={18} />
              <div>
                <h2 className="text-[17px] font-semibold text-white">Claude</h2>
                <p className="mt-0.5 text-[13px] text-white/45">Подключение по MCP — задачи, проекты и заметки прямо в разговоре с Claude</p>
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.03]">
              <ClaudeSettings />
            </div>
          </section>
        )}
        {sections.length === 0 && q && !/claude|клод|mcp|агент/i.test(q) && (
          <p className="px-3 py-10 text-center text-[14px] text-white/40">Ничего не найдено по «{q}»</p>
        )}
        {sections.map(({ g, items }) => (
          <section key={g.id}>
            <div className="mb-3 flex items-end justify-between gap-4 px-1">
              <div>
                <h2 className="text-[17px] font-semibold text-white">{g.label}</h2>
                <p className="mt-0.5 text-[13px] text-white/45">{DESC[g.id] ?? g.desc}</p>
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.03]">
              {items.map((it, i) => (
                <Row key={it.id} item={it} first={i === 0}>
                  {it.control(c, m)}
                </Row>
              ))}
            </div>
          </section>
        ))}
      </div>
      <Overlays m={m} />
    </Screen>
  );
}

function Row({ item, first, children }: { item: Item; first: boolean; children: ReactNode }) {
  const block = item.size === "block";
  return (
    <div className={cn("px-5 py-4", !first && "border-t border-dashed border-white/[0.08]")}>
      <div className={cn("flex gap-6", block ? "flex-col gap-4" : "items-center justify-between")}>
        <div className="min-w-0 max-w-md">
          <div className="text-[15px] text-white/90">{item.label}</div>
          <div className="mt-0.5 text-[13px] leading-5 text-white/45">{item.desc}</div>
        </div>
        <div className={cn("shrink-0", block && "w-full")}>{children}</div>
      </div>
    </div>
  );
}
