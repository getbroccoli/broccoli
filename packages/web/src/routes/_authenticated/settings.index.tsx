import { createFileRoute, redirect } from "@tanstack/react-router";

import { readAllowedSettingsPaths } from "@/features/settings";
import { settingsMenuItems } from "@/shell";

/** Settings opens on the first page the person may open, or Today when their operations open none. */
export const Route = createFileRoute("/_authenticated/settings/")({
  beforeLoad: async ({ context: { me, apolloClient, enabledModules, mode } }) => {
    // Workspace settings open every page, and Terms comes first.
    const [first] = me.operations.includes("MANAGE_WORKSPACE")
      ? ["/settings/terms"]
      : await readAllowedSettingsPaths(
          apolloClient,
          me,
          settingsMenuItems.partsOf(enabledModules).flat(),
          Boolean(me.actingAs),
          mode,
        );
    throw redirect({ to: first ?? "/", replace: true });
  },
});
