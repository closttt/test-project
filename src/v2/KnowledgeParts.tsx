import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";

import { TYPE_ICON } from "@/components/library/libraryMeta";
import type { LibraryItem } from "@/lib/library";
import { faviconUrl, linkMonogram } from "@/lib/links";
import { cn } from "@/lib/utils";

/** Small pieces of База знаний in the v2 look: row actions, site icons, covers, the round check, chips. */

/** Ghost icon button for hover-revealed row actions. */
export function IconAct({ label, onClick, danger, small, children }: { label: string; onClick: () => void; danger?: boolean; small?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "grid shrink-0 place-items-center rounded-md text-white/45 transition-colors hover:bg-white/[0.07]",
        small ? "h-7 w-7" : "h-8 w-8",
        danger ? "hover:text-risk" : "hover:text-white/90"
      )}
    >
      {children}
    </button>
  );
}

/** The site's icon, or its first letter while it loads / when there is none. */
export function SiteIcon({ domain, size = "h-5 w-5" }: { domain?: string; size?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-md bg-white/[0.06]", size)}>
      {!ok && <span className="text-[11px] font-medium text-white/55">{linkMonogram(domain ?? "•")}</span>}
      {domain && (
        <img src={faviconUrl(domain, 64)} alt="" loading="lazy" onLoad={() => setOk(true)} className={cn("absolute h-[70%] w-[70%] object-contain", !ok && "opacity-0")} />
      )}
    </span>
  );
}

/** Cover of a material: the picture, else the site's icon and domain on a quiet plate, else the type glyph. */
export function Cover({ item, loading }: { item: LibraryItem; loading?: boolean }) {
  const [bad, setBad] = useState(false);
  const Icon = TYPE_ICON[item.type];
  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-white/[0.04]">
      {item.coverUrl && !bad ? (
        <img src={item.coverUrl} alt="" loading="lazy" onError={() => setBad(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : loading ? (
        <div className="absolute inset-0 animate-pulse bg-white/[0.05]" />
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          {item.domain ? (
            <span className="flex flex-col items-center gap-2">
              <SiteIcon domain={item.domain} size="h-9 w-9" />
              <span className="text-[12px] text-white/40">{item.domain}</span>
            </span>
          ) : (
            <Icon className="h-6 w-6 text-white/30" strokeWidth={1.5} />
          )}
        </div>
      )}
    </div>
  );
}

/** Small square picture of a material, for rows. */
export function Thumb({ item }: { item: LibraryItem }) {
  const [bad, setBad] = useState(false);
  const Icon = TYPE_ICON[item.type];
  return (
    <span className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.05]">
      {item.coverUrl && !bad ? (
        <img src={item.coverUrl} alt="" loading="lazy" onError={() => setBad(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : item.domain ? (
        <SiteIcon domain={item.domain} size="h-5 w-5" />
      ) : (
        <Icon className="h-4 w-4 text-white/35" strokeWidth={1.6} />
      )}
    </span>
  );
}

/** Round «закрыть» checkbox of a material — closed = status «done» (same round check as tasks). */
export function SeenCheck({ item, onToggle, onImage }: { item: LibraryItem; onToggle: () => void; onImage?: boolean }) {
  const done = item.status === "done";
  const label = done ? "Вернуть в очередь" : "Закрыть";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full transition-colors",
        onImage ? "h-6 w-6" : "h-[1.125rem] w-[1.125rem]",
        done ? "bg-brand text-brand-foreground" : onImage ? "border-[1.5px] border-white/60 bg-black/55 backdrop-blur hover:border-white" : "border-[1.5px] border-white/25 hover:border-white/55"
      )}
    >
      {done && <Check className={onImage ? "h-3.5 w-3.5" : "h-3 w-3"} strokeWidth={3} />}
    </button>
  );
}

/** Filter chip: quiet when off, a light fill when on; an optional count. */
export function Chip({ on, onClick, count, icon, children }: { on?: boolean; onClick?: () => void; count?: number; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] transition-colors",
        on ? "bg-white/[0.12] text-white" : "bg-white/[0.05] text-white/60 hover:bg-white/[0.08] hover:text-white/85"
      )}
    >
      {icon}
      {children}
      {count !== undefined && <span className={cn("tabular-nums", on ? "text-white/60" : "text-white/35")}>{count}</span>}
    </button>
  );
}

/** Segmented control, the Сегодня / Неделя toggle of «Задачи», with optional counts. */
export function Seg<K extends string>({ items, value, onChange }: { items: { id: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex rounded-xl bg-white/[0.05] p-1 text-[13px]">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1", value === it.id ? "bg-white/[0.1] text-white" : "text-white/55 hover:text-white/85")}
        >
          {it.label}
          {it.count !== undefined && <span className={cn("tabular-nums", value === it.id ? "text-white/55" : "text-white/35")}>{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
