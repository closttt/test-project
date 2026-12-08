import type { ReactNode } from "react";

/**
 * Frame of a v2 screen: a slim title bar, a centred reading column that scrolls, the composer
 * pinned at the bottom, and an optional outline column on the right (Context Box «Tools»).
 */
export function Screen({
  title,
  subtitle,
  right,
  composer,
  aside,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  composer?: ReactNode;
  aside?: ReactNode;
  /** Full width instead of the reading column — the week board needs it. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 px-8 pb-3 pt-7">
          <div className={`mx-auto flex items-baseline gap-3 ${wide ? "" : "max-w-3xl"}`}>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em] text-white">{title}</h1>
            {subtitle && <span className="truncate text-[14px] text-white/40">{subtitle}</span>}
            <div className="ml-auto">{right}</div>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-6">
          <div className={`mx-auto space-y-4 pt-2 ${wide ? "h-full" : "max-w-3xl"}`}>{children}</div>
        </div>
        {composer && (
          <div className="shrink-0 px-8 pb-6 pt-2">
            <div className="mx-auto max-w-3xl">{composer}</div>
          </div>
        )}
      </div>
      {aside && <aside className="hidden w-60 shrink-0 border-l border-white/[0.05] px-5 py-6 xl:block">{aside}</aside>}
    </div>
  );
}
