import { createFileRoute } from "@tanstack/react-router";

import { requireFinishedSetup } from "@/features/setup";

/**
 * The auth gate: pages under it need a signed-in user and finished setup, and render in the app
 * shell, which the root route draws around them.
 */
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: (gate) => ({ me: requireFinishedSetup(gate) }),
});
