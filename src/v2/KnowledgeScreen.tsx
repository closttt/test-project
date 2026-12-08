import KnowledgeOverview from "@/design-lab/screens/knowledge/craft/v5";

import { Embedded } from "./Embedded";

/** База знаний — the owner's favourite as it was (library, vault, links, Telegram inbox), in the v2 shell. */
export default function KnowledgeScreen() {
  return (
    <Embedded>
      <KnowledgeOverview />
    </Embedded>
  );
}
