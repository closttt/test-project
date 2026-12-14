/**
 * After every deploy Vercel serves only the new build's /assets — the hashed chunks of the
 * previous build answer 404. A window opened before the deploy (the desktop app stays open for
 * days) still runs the old index, so the first visit to a page it hasn't loaded yet (База знаний,
 * Заметки…) asks for an old chunk and the lazy import fails: blank page or «Что-то пошло не так».
 * The cure is one reload — it picks up the new index and the page opens on the same URL.
 */
const KEY = "crm-stale-build-reload-at";
const GUARD_MS = 20_000;

const PATTERNS = [
  /Failed to fetch dynamically imported module/i, // Chromium / Electron
  /Importing a module script failed/i, // Safari
  /error loading dynamically imported module/i, // Firefox
  /Unable to preload CSS/i, // Vite preload helper
  /is not a valid JavaScript MIME type/i, // an HTML page served instead of a chunk
];

export function isStaleChunkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return PATTERNS.some((re) => re.test(msg));
}

/** True when a reload is allowed now — at most one per GUARD_MS, so a real outage can't loop. */
export function canReloadForNewBuild(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY) || 0) > GUARD_MS;
  } catch {
    return false;
  }
}

/** Reloads onto the fresh build; false when one was just tried (then show the error instead). */
export function reloadForNewBuild(): boolean {
  if (!canReloadForNewBuild()) return false;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
