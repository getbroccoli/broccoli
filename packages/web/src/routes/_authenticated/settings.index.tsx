import { createFileRoute, redirect } from "@tanstack/react-router";

import { readAllowedSettingsPaths } from "@/features/settings";

/** Settings opens on the first page the person may open, or Today when their operations open none. */
export const Route = createFileRoute("/_authenticated/settings/")({
  beforeLoad: async ({ context }) => {
    // Workspace settings open every page, and Terms comes first.
    const [first] = context.me.operations.includes("MANAGE_WORKSPACE")
      ? ["/settings/terms"]
      : await readAllowedSettingsPaths(context);
    throw redirect({ to: first ?? "/", replace: true });
  },
});
