import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen } from "lucide-react";

import { Screen } from "./Screen";

/**
 * Placeholder: the knowledge base (library, vault, links shelf, Telegram inbox) gets its own
 * simplified bento redesign as the next step. Until then this opens the current one.
 */
export default function KnowledgeScreen() {
  return (
    <Screen title="База знаний">
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.05] text-white/55">
          <BookOpen className="h-5 w-5" />
        </span>
        <p className="text-[15px] text-white/85">Новая база знаний — следующим шагом</p>
        <p className="mt-1 max-w-sm text-[14px] text-white/45">Библиотека, хранилище и ссылки останутся, вид — упрощённая плитка. Пока работает прежняя.</p>
        <Link to="/knowledge" className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-4 py-2 text-[14px] text-white/85 hover:bg-white/[0.1]">
          Открыть базу знаний <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>
    </Screen>
  );
}
