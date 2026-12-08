import SettingsPage from "@/design-lab/screens/settings/craft/v1";

import { Embedded } from "./Embedded";

/**
 * Настройки of the simplified app: only what still applies — notifications & sound, integrations
 * (calendar, AI, Notion, mail, cloud) and data. Day plan, pomodoro, client risk, look and sidebar
 * order belong to features /v2 dropped; they stay in the classic settings.
 */
export default function SettingsScreen() {
  return (
    <Embedded>
      <SettingsPage only={["notify", "integrations", "data"]} />
    </Embedded>
  );
}
