import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { DEFAULT_SETUP_INVITE_SEARCH, parseSetupInviteSearch } from "@broccoli/web-sdk/setup";

import { TimeOffStep } from "@/features/timeOff";
import { requireSetupPage } from "@/features/setup";
import { requireModule } from "@/lib/modules";

/** After Approve: the terms the owner's people work under, and turning time off on as setup finishes. */
export const Route = createFileRoute("/setup/time-off")({
  validateSearch: parseSetupInviteSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_SETUP_INVITE_SEARCH)] },
  beforeLoad: (gate) => {
    requireModule(gate.context.enabledModules, "timeOff");
    requireSetupPage("timeOff", gate);
  },
  component: function TimeOff() {
    return <TimeOffStep search={Route.useSearch()} />;
  },
});
