import { createFileRoute, redirect, stripSearchParams } from "@tanstack/react-router";

import { DEFAULT_STUDIO_SEARCH, StudioPage, studioSearch } from "@/features/settings";

/** The owner's preview and what the team uses; only the owner enters, and never inside a sandbox. */
export const Route = createFileRoute("/_authenticated/settings/studio")({
  validateSearch: studioSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_STUDIO_SEARCH)] },
  beforeLoad: ({ context: { me, mode } }) => {
    if (!me.isOwner || mode === "SANDBOX") {
      throw redirect({ to: "/settings", replace: true });
    }
  },
  component: StudioPage,
});
