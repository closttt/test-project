import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

import type { McpInfo } from "@/components/DesktopBridge";
import { cn } from "@/lib/utils";

/** Claude's mark (the coral spark) — drawn here, no image file. */
export function ClaudeMark({ size = 20 }: { size?: number }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {rays.map((deg, i) => (
        <rect key={deg} x="11" y={i % 2 ? 3.2 : 1.6} width="2" height={i % 2 ? 7.6 : 9.2} rx="1" fill="#D97757" transform={`rotate(${deg} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="2.2" fill="#D97757" />
    </svg>
  );
}

/**
 * «Claude» in Настройки: connect Claude Code / Claude Desktop to the CRM over MCP, and choose whether
 * agents may write. The MCP server ships inside the Mac app (desktop/mcp/server.cjs) and works
 * through the running app, so it only exists there — in a browser this says so.
 */
export function ClaudeSettings() {
  const mcp = typeof window !== "undefined" ? window.taskManagerDesktop?.mcp : undefined;
  const [info, setInfo] = useState<McpInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!mcp) return;
    mcp.info().then(setInfo).catch(() => undefined);
    const onFocus = () => mcp.info().then(setInfo).catch(() => undefined);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [mcp]);

  const run = async (key: string, fn: () => Promise<McpInfo | null>) => {
    setBusy(key);
    setError(null);
    try {
      const next = await fn();
      if (next) setInfo(next);
    } catch (e) {
      setError(String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
    } finally {
      setBusy(null);
    }
  };

  if (!mcp) {
    return (
      <Row icon={<ClaudeMark />} title="Claude Code и Claude Desktop" desc="Подключение через MCP работает в приложении «Таск менеджер» для Mac — откройте настройки там." />
    );
  }

  return (
    <>
      <Row
        icon={<ClaudeMark />}
        title="Claude Code"
        desc="Задачи, проекты и заметки прямо в разговоре с Claude Code."
        status={info?.claudeCode.connected ? "Подключено" : undefined}
        right={
          info?.claudeCode.installed && !info.claudeCode.connected ? (
            <Btn primary disabled={busy === "code"} onClick={() => run("code", mcp.connectCode)}>
              {busy === "code" ? "Подключаю…" : "Подключить"}
            </Btn>
          ) : undefined
        }
      >
        {info && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-black/30 py-1.5 pl-3 pr-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-white/70" title={info.command}>
              {info.command}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(info.command).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-white/60 hover:bg-white/[0.07] hover:text-white/90"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Скопировано" : "Копировать"}
            </button>
          </div>
        )}
      </Row>
      <Row
        icon={<ClaudeMark />}
        title="Claude Desktop"
        desc={info?.claudeDesktop.connected ? "Готово — перезапустите Claude Desktop, чтобы он увидел «Таск менеджер»." : "Пропишем «Таск менеджер» в настройки Claude Desktop."}
        status={info?.claudeDesktop.connected ? "Подключено" : undefined}
        right={
          !info?.claudeDesktop.connected ? (
            <Btn primary disabled={busy === "desktop"} onClick={() => run("desktop", mcp.connectDesktop)}>
              {busy === "desktop" ? "Подключаю…" : "Подключить"}
            </Btn>
          ) : undefined
        }
      />
      <Row
        title="Доступ на запись"
        desc="Claude сможет добавлять и менять задачи, закрывать их и писать заметки. Удалять — никогда. Выключите, чтобы оставить только чтение."
        right={info && <Switch on={info.write} disabled={busy === "write"} onChange={(on) => run("write", () => mcp.setWrite(on))} />}
      />
      {error && <div className="border-t border-dashed border-white/[0.08] px-5 py-3 text-[13px] text-risk">{error}</div>}
    </>
  );
}

function Row({ icon, title, desc, status, right, children }: { icon?: ReactNode; title: string; desc: string; status?: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-t border-dashed border-white/[0.08] px-5 py-4 first:border-t-0">
      <div className="flex items-center gap-4">
        {icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.05]">{icon}</span>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[15px] text-white/90">
            {title}
            {status && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2 py-0.5 text-[12px] text-white/60">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {status}
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[13px] leading-5 text-white/45">{desc}</div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      {children}
    </div>
  );
}

function Btn({ primary, disabled, onClick, children }: { primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-lg px-3 py-1.5 text-[13px] transition-opacity disabled:opacity-50",
        primary ? "bg-brand font-medium text-brand-foreground hover:opacity-90" : "bg-white/[0.07] text-white/85 hover:bg-white/[0.1]"
      )}
    >
      {children}
    </button>
  );
}

function Switch({ on, disabled, onChange }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative h-6 w-10 rounded-full transition-colors disabled:opacity-50", on ? "bg-brand" : "bg-white/[0.12]")}
    >
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", on ? "left-[1.125rem]" : "left-0.5")} />
    </button>
  );
}
