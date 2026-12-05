import { createFileRoute } from "@tanstack/react-router";

import { requireSetupPage, StartStep } from "@/features/setup";

/** The owner chooses how to start: just themselves, their people, or the demo. */
export const Route = createFileRoute("/setup/start")({
  beforeLoad: (gate) => {
    requireSetupPage("start", gate);
  },
  component: StartStep,
});
