import { createFileRoute, Outlet } from "@tanstack/react-router";

import { TimeOffSettings } from "@/features/timeOff";
import { requireModule } from "@/lib/modules";

export const Route = createFileRoute("/_authenticated/settings/time-off")({
  // Its type pages below open only through here.
  beforeLoad: ({ context }) => requireModule(context.enabledModules, "timeOff"),
  component: () => (
    <>
      <TimeOffSettings />
      {/* One time off type opens over the list. */}
      <Outlet />
    </>
  ),
});
