import { StudentsSection } from "@/components/StudentsSection";

import { Screen } from "./Screen";

/** «Ученики» — what stays of «Клиенты»: students and their monthly payments. */
export default function StudentsScreen() {
  return (
    <Screen title="Ученики" subtitle="оплаты по месяцам">
      <StudentsSection />
    </Screen>
  );
}
