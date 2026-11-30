import { createFileRoute } from "@tanstack/react-router";

import { TimeOffPage, timeOffSearch } from "@/features/timeOff";
import { requireModule } from "@/lib/modules";

export const Route = createFileRoute("/_authenticated/time-off")({
  validateSearch: timeOffSearch,
  beforeLoad: ({ context }) => requireModule(context.enabledModules, "timeOff"),
  component: TimeOffPage,
});
