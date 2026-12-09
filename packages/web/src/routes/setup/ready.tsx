import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { DEFAULT_SETUP_INVITE_SEARCH, parseSetupInviteSearch } from "@getbroccoli/web-sdk/setup";

import { ReadyStep } from "@/features/imports";
import { requireSetupPage } from "@/features/setup";

/** The last step with an existing owner: what it adds and the invites it sends. */
export const Route = createFileRoute("/setup/ready")({
  validateSearch: parseSetupInviteSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_SETUP_INVITE_SEARCH)] },
  beforeLoad: (gate) => {
    requireSetupPage("ready", gate);
  },
  component: function Ready() {
    return <ReadyStep search={Route.useSearch()} />;
  },
});
