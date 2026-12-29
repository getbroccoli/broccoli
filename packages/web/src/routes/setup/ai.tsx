import { createFileRoute } from "@tanstack/react-router";

import { AiStep } from "@/features/ai";
import { requireSetupPage, SetupLayout } from "@/features/setup";
import { t } from "@/i18n";

/** The owner chooses what AI may read and, on their own server, which AI Broccoli uses. */
export const Route = createFileRoute("/setup/ai")({
  beforeLoad: (gate) => {
    requireSetupPage("ai", gate);
  },
  component: function SetupAi() {
    const { mode } = Route.useRouteContext().setupFlow;
    return (
      <SetupLayout
        step="ai"
        title={t("setup.ai.title")}
        description={t(mode === "MANAGED" ? "setup.ai.managedDescription" : "setup.ai.description")}
      >
        <AiStep />
      </SetupLayout>
    );
  },
});
