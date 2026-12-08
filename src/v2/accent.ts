import type { CSSProperties } from "react";

/**
 * Interface accent of /v2 — sand beige, picked by the owner from six calm options (indigo, blue,
 * sage, amber, coral, mono). The brand lime (#adfb0c) stays for the website: too loud for an app.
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

/** Chosen by the owner on 08.12.2026: a calm sand beige. */
export const ACCENT: Accent = { id: "sand", label: "Бежевый", hex: "#dcc39a", hsl: "37 49% 73%", fg: "#1a140b" };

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
