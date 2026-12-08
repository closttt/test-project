import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * A section of a box, as in Context Box: a card with a collapsing header — chevron, icon, title,
 * an optional quiet extra (progress, count) — and its content below a dotted rule.
 */
export function Section({
  id,
  icon,
  title,
  extra,
  action,
  defaultOpen = true,
  children,
}: {
  id?: string;
  icon: ReactNode;
  title: string;
  extra?: ReactNode;
  action?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section id={id} className="scroll-mt-6 rounded-2xl bg-white/[0.025] px-3 pb-3 pt-2">
      <header className="flex items-center gap-3 px-2 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Свернуть" : "Развернуть"}
          className="rounded p-0.5 text-white/40 hover:text-white/80"
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform", !open && "-rotate-90")} />
        </button>
        <span className="text-white/45">{icon}</span>
        <h2 className="text-[15px] font-medium text-white/90">{title}</h2>
        {extra && <span className="text-[13px] text-white/40">{extra}</span>}
        <div className="ml-auto">{action}</div>
      </header>
      {open && <div className="mt-1 border-t border-dashed border-white/[0.08] pt-3">{children}</div>}
    </section>
  );
}

/** Thin ring + percent, the box's task progress. */
export function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          stroke="hsl(var(--brand))"
          strokeWidth="2"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          strokeLinecap="round"
          transform="rotate(-90 8 8)"
        />
      </svg>
      {pct}%
    </span>
  );
}
