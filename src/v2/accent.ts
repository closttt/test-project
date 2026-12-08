import type { CSSProperties } from "react";

/**
 * Interface accent of /v2 — on trial: the owner picks one from the sidebar, then it gets fixed
 * and the picker goes. The brand lime (#adfb0c) stays for the website; in the app it was too loud.
 * `hsl` feeds the shadcn tokens (--brand, --success, --ring), `hex` the embedded craft screens,
 * `fg` is the text colour on top of the accent.
 */
export interface Accent {
  id: string;
  label: string;
  hex: string;
  hsl: string;
  fg: string;
}

export const ACCENT_OPTIONS: Accent[] = [
  { id: "indigo", label: "Индиго", hex: "#7c7ff5", hsl: "239 86% 72%", fg: "#ffffff" },
  { id: "blue", label: "Синий", hex: "#4c8dff", hsl: "218 100% 65%", fg: "#ffffff" },
  { id: "sage", label: "Шалфей", hex: "#5fcfa0", hsl: "155 54% 59%", fg: "#06140e" },
  { id: "amber", label: "Янтарь", hex: "#f0b24a", hsl: "38 85% 62%", fg: "#1a1206" },
  { id: "coral", label: "Коралл", hex: "#ff7f6e", hsl: "7 100% 72%", fg: "#1d0a07" },
  { id: "mono", label: "Монохром", hex: "#ededed", hsl: "0 0% 93%", fg: "#0a0a0a" },
];

const KEY = "crm-v2-accent";

export function loadAccent(): Accent {
  try {
    const id = localStorage.getItem(KEY);
    return ACCENT_OPTIONS.find((a) => a.id === id) ?? ACCENT_OPTIONS[0];
  } catch {
    return ACCENT_OPTIONS[0];
  }
}

export function saveAccent(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* trial convenience only */
  }
}

function hexToHsl(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return `0 0% ${Math.round(l * 100)}%`;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round(h * 60)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** The CSS variables an accent sets (shadcn tokens + the craft kit's). */
export function accentVars(a: Accent): CSSProperties {
  return {
    "--brand": a.hsl,
    "--brand-foreground": hexToHsl(a.fg),
    "--success": a.hsl,
    "--success-foreground": hexToHsl(a.fg),
    "--ring": a.hsl,
    "--craft-accent": a.hex,
    "--craft-accent-hover": a.hex,
    "--craft-accent-fg": a.fg,
    "--craft-tile": a.hex,
  } as CSSProperties;
}
