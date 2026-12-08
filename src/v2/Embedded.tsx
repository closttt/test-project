import type { ReactNode } from "react";

import { CraftEmbedContext } from "@/design-lab/screens/_kit/craftShell";

/** Hosts a classic craft screen (База знаний, Настройки) inside the v2 panel, as it was. */
export function Embedded({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <CraftEmbedContext.Provider value>{children}</CraftEmbedContext.Provider>
    </div>
  );
}
